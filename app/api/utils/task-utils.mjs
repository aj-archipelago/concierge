import { Queue } from "bullmq";
import { getRedisConnection } from "./redis.mjs";
import Task from "../models/task.mjs";
import { isBoundedBackgroundTask } from "./background-policy.mjs";
import { getNormalizedYouTubeTranscriptionAccessErrorMessage } from "../../../src/utils/transcriptionErrors.js";
import {
    clearTaskCancellation,
    getTaskLiveState,
    mergeTaskLiveState,
    requestTaskCancellation,
    TASK_LIVE_STALE_MS,
} from "./task-liveness.mjs";

const requestProgressQueue = new Queue("task", {
    connection: getRedisConnection(),
});

const ABANDONED_TASK_THRESHOLD = TASK_LIVE_STALE_MS;

const terminalTaskStatuses = new Set([
    "completed",
    "failed",
    "cancelled",
    "abandoned",
    "waiting",
]);
export const RESULT_DATA_REQUIRED_TASK_TYPES = new Set([
    "subtitle-translate",
    "transcribe",
]);
export const MISSING_COMPLETION_DATA_MESSAGE =
    "Task completed without returning result data. Please try again.";

const nonRunningJobStates = new Set([
    "delayed",
    "paused",
    "prioritized",
    "waiting",
    "waiting-children",
]);

function getTaskActivityDate(task) {
    return task?.lastHeartbeat || task?.updatedAt || task?.createdAt || null;
}

function isTaskStale(task) {
    const activityDate = getTaskActivityDate(task);
    if (!activityDate) return true;
    return (
        new Date(activityDate).getTime() < Date.now() - ABANDONED_TASK_THRESHOLD
    );
}

async function getTaskJobState(task) {
    if (!task?.jobId) {
        return { job: null, state: null };
    }

    const job = await requestProgressQueue.getJob(task.jobId);
    if (!job) {
        return { job: null, state: null };
    }

    return { job, state: await job.getState() };
}

/**
 * Checks if a task should be marked as abandoned and updates it if necessary
 * @param {Object} task - The task document to check
 * @returns {Object} The potentially updated task
 */
export async function checkAndUpdateAbandonedTask(task) {
    if (!task) return task;

    // The durable handoff outbox repairs pending continuation enqueues. Do not
    // classify an interrupted enqueue as abandoned before its next minute tick.
    if (task.status === "pending" && task.assistantTurn > 0) return task;

    if (terminalTaskStatuses.has(task.status)) {
        return task;
    }

    const liveState = await getTaskLiveState(task._id);
    if (liveState) {
        return mergeTaskLiveState(task, liveState);
    }

    const { state: jobState } = await getTaskJobState(task);
    if (nonRunningJobStates.has(jobState)) {
        return task;
    }

    if (jobState === "active") {
        return task;
    }

    if (isTaskStale(task)) {
        task = await Task.findOneAndUpdate(
            {
                _id: task._id,
                status: { $nin: Array.from(terminalTaskStatuses) },
            },
            {
                status: "abandoned",
            },
            { new: true },
        );

        if (task) {
            // Call handler's handleError method if it exists for abandoned tasks
            // This allows task-specific cleanup (e.g., updating MediaItem for media-generation)
            try {
                const { loadTaskDefinition } = await import(
                    "../../../src/utils/task-loader.mjs"
                );
                const { getClient } = await import("../../../jobs/graphql.mjs");
                const handler = await loadTaskDefinition(task.type, true);
                if (!handler) return task;
                const client = await getClient();

                if (typeof handler.handleError === "function") {
                    const abandonedError = new Error(
                        "Task was abandoned due to inactivity",
                    );
                    await handler.handleError(
                        task._id.toString(),
                        abandonedError,
                        { userId: task.owner.toString() },
                        client,
                    );
                }
            } catch (handlerError) {
                console.error(
                    "Error calling handler.handleError for abandoned task:",
                    handlerError,
                );
                // Don't throw - abandoned check should succeed even if handler fails
            }

            await copyTaskToChatMessage(task);
        }
    }
    return task;
}

const jobStatusToTaskStatus = {
    completed: "completed",
    failed: "failed",
    waiting: "pending",
    active: "in_progress",
    delayed: "pending",
};

function getTranscriptionErrorContext(task) {
    return {
        isYoutube: task?.metadata?.isYoutube,
        url: task?.metadata?.url,
    };
}

function normalizeTaskStatusText(message, task) {
    if (task?.type !== "transcribe") return null;

    return getNormalizedYouTubeTranscriptionAccessErrorMessage(
        message,
        getTranscriptionErrorContext(task),
    );
}

/**
 * Copies task data to the associated chat message if the task was invoked from a chat
 * @param {Object} task - The task document to copy
 * @returns {Promise<void>}
 */
export async function copyTaskToChatMessage(task) {
    if (!task?.invokedFrom?.source === "chat" || !task?.invokedFrom?.chatId) {
        return;
    }

    const Chat = (await import("../models/chat.mjs")).default;
    const chat = await Chat.findById(task.invokedFrom.chatId);
    if (!chat) {
        return;
    }

    const { updateChatMessageByTaskId } = await import(
        "../chats/message-store.js"
    );
    await updateChatMessageByTaskId(chat, task._id, task);
}

/**
 * Syncs the task status with BullMQ job status if jobId is present.
 * If the job is failed, updates the task in the DB.
 * @param {Object} task - The task document to check and update
 * @returns {Object} The potentially updated task
 */
export async function syncTaskWithBullMQJob(task) {
    if (!task?.jobId) return task;

    const job = await requestProgressQueue.getJob(task.jobId);

    if (!job) return task;
    const status = await job.getState();
    // BullMQ marks a job active before admission claims execution. Polling
    // must not turn that pickup into evidence of an interrupted prior run,
    // or reset a running task when its queue receipt is deferred.
    const workerOwnsExecutionState =
        isBoundedBackgroundTask(task.type) || task.type === "assistant-run";
    const queueCanSetStatus =
        !workerOwnsExecutionState ||
        status === "completed" ||
        status === "failed";

    let update = {};
    const isTerminalTask = terminalTaskStatuses.has(task.status);
    const normalizedStatusText = normalizeTaskStatusText(task.statusText, task);

    if (normalizedStatusText && task.status === "failed") {
        if (task.statusText !== normalizedStatusText) {
            update.statusText = normalizedStatusText;
        }
    } else if (normalizedStatusText && !isTerminalTask) {
        update.status = "failed";
        update.statusText = normalizedStatusText;
    } else if (
        status === "completed" &&
        RESULT_DATA_REQUIRED_TASK_TYPES.has(task.type) &&
        task.data == null &&
        !isTerminalTask
    ) {
        update.status = "failed";
        update.statusText = MISSING_COMPLETION_DATA_MESSAGE;
    } else if (
        queueCanSetStatus &&
        jobStatusToTaskStatus[status] &&
        task.status !== jobStatusToTaskStatus[status] &&
        task.status !== "cancelled" &&
        !isTerminalTask
    ) {
        update.status = jobStatusToTaskStatus[status];
        if (job.failedReason) {
            update.statusText =
                normalizeTaskStatusText(job.failedReason, task) ||
                job.failedReason;
        }
    }

    if (
        !normalizedStatusText &&
        job &&
        job.failedReason &&
        task.status !== "failed" &&
        !isTerminalTask
    ) {
        update.status = "failed";
        update.statusText =
            normalizeTaskStatusText(job.failedReason, task) || job.failedReason;
    }

    if (Object.keys(update).length > 0) {
        const updatedTask = await Task.findByIdAndUpdate(task._id, update, {
            new: true,
        });

        const resultingStatus = update.status || task.status;
        if (resultingStatus === "failed" || resultingStatus === "completed") {
            await copyTaskToChatMessage(updatedTask || task);
        }

        return updatedTask || task;
    }

    return task;
}

/**
 * Removes the task object from the associated chat message while keeping the taskId reference
 * @param {Object} task - The task document
 * @returns {Promise<void>}
 */
export async function removeTaskFromChatMessage(task) {
    if (!task?.invokedFrom?.source === "chat" || !task?.invokedFrom?.chatId) {
        return;
    }

    const Chat = (await import("../models/chat.mjs")).default;
    const chat = await Chat.findById(task.invokedFrom.chatId);
    if (!chat) {
        return;
    }

    const { updateChatMessageByTaskId } = await import(
        "../chats/message-store.js"
    );
    await updateChatMessageByTaskId(chat, task._id, null);
}

/**
 * Retries a failed or abandoned task by re-adding it to the BullMQ queue and updating its status.
 * @param {Object} task - The task document to retry
 * @returns {Object} The updated task
 */
export async function retryTask(task) {
    if (!task) throw new Error("No task provided");

    console.log(`Trying to retry task ${task._id}. Job ID ${task.jobId}`);
    if (
        task.status !== "failed" &&
        task.status !== "abandoned" &&
        task.status !== "cancelled"
    ) {
        throw new Error(
            "Only failed, abandoned or cancelled tasks can be retried",
        );
    }

    if (task.type === "assistant-run") {
        if (
            task.status === "failed" &&
            !task.assistantDepth &&
            task.assistantTeamRevision > 0
        ) {
            const { default: User } = await import("../models/user.mjs");
            const { getAssistantConversation } = await import(
                "./colleague-chat.js"
            );
            const { executeCoordinationTool } = await import(
                "./assistant-coordination.mjs"
            );
            const user = await User.findById(task.owner);
            const { chat, entityId } = await getAssistantConversation(
                user,
                task,
            );
            await executeCoordinationTool({
                user,
                entity: { id: entityId },
                binding: { anchor: true, chatId: String(chat?._id || "") },
                tool: "updateassistantteam",
                args: {
                    teamId: String(task._id),
                    revision: task.assistantTeamRevision,
                    resume: true,
                },
            });
            return Task.findById(task._id);
        }
        throw Object.assign(
            new Error(
                "Review the assistant handoff before starting a new task",
            ),
            { status: 409 },
        );
    }
    if (task.type === "file-review") {
        await clearTaskCancellation(task._id);
        const { resumeFileReviewTask } = await import("./file-review.mjs");
        const resumed = await resumeFileReviewTask(task);
        await removeTaskFromChatMessage(resumed || task);
        return resumed || Task.findById(task._id);
    }
    if (isBoundedBackgroundTask(task.type)) {
        return retryBoundedTask(task);
    }

    let retried = false;

    if (task.jobId) {
        await clearTaskCancellation(task._id);
        let job = await requestProgressQueue.getJob(task.jobId);

        if (!job) return task;

        const status = await job.getState();

        if (status === "failed") {
            await job.retry();
        } else {
            console.log(
                `Job ${task.jobId} is not failed. Will create a new job for this task.`,
            );
            const data = job.data;
            try {
                await job.discard();
                await job.remove();
            } catch (error) {
                // This can happen if there's a lock on the job, in which case we can just ignore it
            }

            delete data.id;

            job = await requestProgressQueue.add("task", data);

            await Task.findByIdAndUpdate(
                task._id,
                {
                    jobId: job.id,
                    lastHeartbeat: new Date(),
                },
                { new: true },
            );
        }
        retried = true;
    }

    if (retried) {
        // Update task status
        task.status = "pending";
        task.statusText = "";
        task = await Task.findByIdAndUpdate(
            task._id,
            {
                status: "pending",
                statusText: "",
            },
            { new: true },
        );

        // Remove cached task object from chat message
        await removeTaskFromChatMessage(task);
    }

    console.log(`Retried task ${task._id}. Job ID ${task.jobId}`);
    return task;
}

async function retryBoundedTask(task) {
    const live = await getTaskLiveState(task._id);
    const job = task.jobId
        ? await requestProgressQueue.getJob(task.jobId)
        : null;
    if (live || (job && (await job.getState()) === "active")) {
        throw Object.assign(
            new Error(
                "The previous worker is still finishing. Please retry shortly.",
            ),
            { status: 409 },
        );
    }
    const turn = task.assistantTurn ?? 0;
    if (turn >= 31) {
        throw Object.assign(
            new Error("This task has reached its 32-turn limit"),
            {
                status: 409,
            },
        );
    }
    // An explicit retry authorizes another execution, not an automatic replay
    // of the old receipt. Advancing the existing turn fences stale deliveries
    // and counts the attempt against the same workflow budget.
    const claimed = await Task.findOneAndUpdate(
        {
            _id: task._id,
            owner: task.owner,
            status: task.status,
            assistantTurn: turn === 0 ? { $in: [0, null] } : turn,
        },
        {
            $set: {
                status: "pending",
                statusText: "",
                // CSFLE requires a string for this encrypted field.
                error: "",
                progress: 0,
                executionStartedAt: null,
                cortexRequestId: null,
                assistantPending: false,
                assistantSelfContinue: false,
                dispatchPending: false,
                jobId: `assistant-${task._id}-${turn + 1}`,
                lastHeartbeat: new Date(),
                assistantTurn: turn + 1,
            },
        },
        { new: true },
    );
    if (!claimed) return Task.findById(task._id);

    await clearTaskCancellation(task._id);
    // Mongo is committed first. The existing pending-turn outbox can repair
    // an interrupted enqueue with this deterministic receipt. Admission's
    // Redis quarantine remains intact until prior remote work expires.
    const { enqueueAssistantContinuation } = await import("./tasks.js");
    await enqueueAssistantContinuation(claimed);
    await removeTaskFromChatMessage(claimed);
    return Task.findById(task._id);
}

/**
 * Deletes a task and its associated BullMQ job if it exists
 * @param {string} taskId - The ID of the task to delete
 * @param {string} userId - The ID of the user who owns the task
 * @returns {Promise<boolean>} True if deletion was successful
 * @throws {Error} If task deletion fails or task doesn't exist
 */
export async function deleteTask(taskId, userId) {
    try {
        // Delete the task from the database
        const result = await Task.findOneAndDelete({
            _id: taskId,
            owner: userId,
        });

        if (!result) {
            throw new Error("Task not found");
        }

        return true;
    } catch (error) {
        console.error("Error deleting task:", taskId, error);
        throw error;
    }
}

/**
 * Cancels a task by removing its BullMQ job and updating its status
 * @param {string} taskId - The ID of the task to cancel
 * @param {string} userId - The ID of the user who owns the task
 * @returns {Promise<Object>} The updated task
 * @throws {Error} If task cancellation fails or task doesn't exist
 */
export async function cancelTask(taskId, userId) {
    try {
        // Find the request and verify ownership
        const task = await Task.findOne({
            _id: taskId,
            owner: userId,
        });

        if (!task) {
            throw new Error("Request not found");
        }

        await requestTaskCancellation(taskId);

        // Get active jobs for this request
        const jobs = await requestProgressQueue.getJobs(["waiting"]);
        const job = jobs.find((job) => job.data.taskId === taskId);

        if (job) {
            await job.remove();
            await clearTaskCancellation(taskId);
        }

        // Update request status
        const updatedTask = await Task.findOneAndUpdate(
            { _id: taskId },
            { status: "cancelled" },
            { new: true },
        );

        // Stop the whole handoff tree when its originating task is cancelled.
        // Marking the root first prevents the scheduler from starting more work.
        if (String(task.assistantRootId || "") === String(task._id)) {
            const children = await Task.find({
                owner: userId,
                assistantRootId: task._id,
                _id: { $ne: task._id },
                status: { $in: ["pending", "in_progress", "waiting"] },
            });
            for (const child of children)
                await cancelTask(String(child._id), userId);
        }

        // Call handler's cancelRequest method if it exists
        // This allows task-specific cleanup (e.g., updating MediaItem for media-generation)
        try {
            const { loadTaskDefinition } = await import(
                "../../../src/utils/task-loader.mjs"
            );
            const { getClient } = await import("../../../jobs/graphql.mjs");
            const handler = await loadTaskDefinition(task.type, true);
            if (handler) {
                const client = await getClient();
                if (typeof handler.cancelRequest === "function") {
                    await handler.cancelRequest(taskId, client);
                }
            }
        } catch (handlerError) {
            console.error("Error calling handler.cancelRequest:", handlerError);
            // Don't throw - cancellation should succeed even if handler fails
        }

        // Copy the cancelled task to chat message
        await copyTaskToChatMessage(updatedTask);

        return updatedTask;
    } catch (error) {
        console.error("Cancel task error:", error);
        throw error;
    }
}
