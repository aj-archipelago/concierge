import { reconcileBackgroundTasks } from "./background-reconcile.mjs";
import {
    claimAutomationDispatch,
    releaseAutomationDispatch,
} from "../app/api/utils/automation-dispatch-lock.mjs";
import User from "../app/api/models/user.mjs";
import {
    colleagueRequest,
    requireColleague,
} from "../app/api/utils/colleagues.js";
import { deliverColleagueMessages } from "./colleague-delivery.js";
import { reconcileAssistantMessages } from "../app/api/utils/assistant-coordination.mjs";
import { Queue, Worker } from "bullmq";
import { getRedisConnection } from "../app/api/utils/redis.mjs";
import { createBackgroundTask } from "../app/api/utils/tasks.js";
import Task from "../app/api/models/task.mjs";
import { BACKGROUND_RUNTIME_ERROR } from "../app/api/utils/background-policy.mjs";
import Automation from "../app/api/models/automation.js";
import {
    AUTOMATION_TASK_TYPE,
    calculateNextRunAt,
    hasActiveAutomationRun,
} from "../app/api/automations/utils.js";
import { ensureDbConnection } from "./db-connection.js";
import { Logger } from "./logger.js";
import { managedWorker } from "./managed-worker.js";

const QUEUE_NAME = "automation-scheduler";
const SCHEDULER_TICK_JOB = "automation-scheduler-tick";
const SCHEDULER_REPEAT = { every: 60 * 1000 };

/** Exclude manual schedules and docs without a runnable frequency */
const SCHEDULED_FREQUENCIES = ["hourly", "daily", "weekly", "files", "once"];

const connection = getRedisConnection();
const queue = new Queue(QUEUE_NAME, { connection });

async function hasActiveRun(automation) {
    return hasActiveAutomationRun(automation._id, automation.owner);
}

export async function enqueueDueAutomation(automation, logger) {
    const now = new Date();
    const scheduledFor = automation.nextRunAt || now;
    const nextRunAt = calculateNextRunAt(
        automation.schedule,
        automation.timezone,
        now,
    );
    const claimed = await claimAutomationDispatch(automation._id, {
        enabled: true,
        "schedule.frequency": { $in: SCHEDULED_FREQUENCIES },
        nextRunAt: automation.nextRunAt,
    });
    const advance = (fields = {}) =>
        releaseAutomationDispatch(claimed, {
            nextRunAt,
            ...(claimed?.schedule?.frequency === "once"
                ? { enabled: false }
                : {}),
            ...fields,
        });

    if (!claimed) {
        return;
    }

    if (await hasActiveRun(claimed)) {
        // A one-time appointment must survive an overlapping manual run.
        if (claimed.schedule.frequency === "once")
            await releaseAutomationDispatch(claimed);
        else await advance();
        logger.log(`Skipped automation ${claimed._id}; run already active`);
        return;
    }

    let fingerprint = null;
    try {
        if (claimed.entityId) {
            const user = await User.findById(claimed.owner);
            await requireColleague(user, claimed.entityId, { runnable: true });
            if (claimed.schedule.frequency === "files") {
                const watch = await colleagueRequest("watch", {
                    userId: user.contextId,
                    entityId: claimed.entityId,
                    path: claimed.schedule.watchPath,
                });
                fingerprint = watch.fingerprint;
                if (claimed.watchError)
                    await Automation.findByIdAndUpdate(claimed._id, {
                        $set: { watchError: null },
                    });
                if (
                    fingerprint &&
                    claimed.watchFingerprint &&
                    fingerprint !== claimed.watchFingerprint &&
                    fingerprint !== claimed.watchCandidate
                ) {
                    await advance({ watchCandidate: fingerprint });
                    return;
                }
                if (
                    !fingerprint ||
                    !claimed.watchFingerprint ||
                    fingerprint === claimed.watchFingerprint
                ) {
                    await advance(
                        fingerprint
                            ? {
                                  watchFingerprint: fingerprint,
                                  watchCandidate: fingerprint,
                              }
                            : {},
                    );
                    return;
                }
            }
        }
    } catch (error) {
        // Keep one-time work due until its assistant is available again.
        if (claimed.schedule.frequency === "once")
            await releaseAutomationDispatch(claimed, {
                watchError: error.message,
            });
        else await advance({ watchError: error.message });
        logger.log(`Skipped colleague task ${claimed._id}: ${error.message}`);
        return;
    }
    try {
        if (claimed.schedule.frequency !== "once") {
            const recent = await Task.find({
                owner: claimed.owner,
                automationRefId: claimed._id,
            })
                .sort({ createdAt: -1 })
                .limit(3)
                .select(
                    "status statusText automation.trigger lastHeartbeat updatedAt",
                );
            if (
                recent.length === 3 &&
                recent.every(
                    (run) =>
                        run.status === "failed" &&
                        run.automation?.trigger === "scheduled" &&
                        run.statusText === BACKGROUND_RUNTIME_ERROR,
                )
            ) {
                const retryAt = new Date(
                    +(recent[0].lastHeartbeat || recent[0].updatedAt) +
                        6 * 3600000,
                );
                if (retryAt > now) {
                    await advance({
                        nextRunAt: retryAt,
                        timeoutBackoffUntil: retryAt,
                    });
                    return;
                }
            }
        }
        await createBackgroundTask({
            userId: claimed.owner,
            type: AUTOMATION_TASK_TYPE,
            idempotencyKey: `schedule:${claimed._id}:${new Date(scheduledFor).toISOString()}`,
            timeout: 15 * 60 * 1000,
            metadata: {
                automationId: claimed._id.toString(),
                automationName: claimed.name,
                automationSlug: claimed.slug,
                trigger:
                    claimed.schedule.frequency === "files"
                        ? "files"
                        : "scheduled",
                scheduledFor,
                inputs: claimed.inputs || null,
            },
            invokedFrom: { source: "automation" },
            automation: {
                automationId: claimed._id,
                trigger: "scheduled",
                scheduledFor,
            },
        });

        await advance({
            lastEnqueuedAt: now,
            timeoutBackoffUntil: null,
            watchError: null,
            ...(fingerprint
                ? {
                      watchFingerprint: fingerprint,
                      watchCandidate: fingerprint,
                  }
                : {}),
        });
    } catch (error) {
        // Preserve the due slot; the durable task outbox covers a crash after
        // task creation or an enqueue whose acknowledgement was lost.
        await releaseAutomationDispatch(claimed);
        throw error;
    }
    logger.log(`Enqueued automation ${claimed._id}`);
}

export async function enqueueDueAutomations(logger) {
    const now = new Date();
    await reconcileBackgroundTasks(logger);
    const missing = await Automation.find({
        enabled: true,
        "schedule.frequency": { $in: SCHEDULED_FREQUENCIES },
        nextRunAt: null,
    })
        .sort({ _id: 1 })
        .limit(100)
        .lean();
    for (const automation of missing) {
        await Automation.findOneAndUpdate(
            {
                _id: automation._id,
                nextRunAt: null,
                updatedAt: automation.updatedAt,
            },
            {
                $set: {
                    nextRunAt: calculateNextRunAt(
                        automation.schedule,
                        automation.timezone,
                        now,
                    ),
                },
            },
        );
    }
    const dueAutomations = await Automation.find({
        enabled: true,
        // Exclude manual-only and null nextRunAt — BSON null satisfies $lte
        "schedule.frequency": { $in: SCHEDULED_FREQUENCIES },
        nextRunAt: { $ne: null, $lte: now },
    })
        .sort({ nextRunAt: 1, _id: 1 })
        .limit(200)
        .lean();
    for (const automation of dueAutomations) {
        try {
            await enqueueDueAutomation(automation, logger);
        } catch (error) {
            logger.log(
                `Automation dispatch failed ${automation._id}: ${error.message}`,
            );
        }
    }
}

async function ensureRepeatableJob() {
    const repeatableJobs = await queue.getRepeatableJobs();
    const existing = repeatableJobs.find(
        (job) => job.name === SCHEDULER_TICK_JOB,
    );
    if (!existing) {
        await queue.add(
            SCHEDULER_TICK_JOB,
            {},
            {
                repeat: SCHEDULER_REPEAT,
                removeOnComplete: { age: 24 * 3600 },
                removeOnFail: { age: 24 * 3600 },
            },
        );
    }
}

export async function runSchedulerTick(logger) {
    let handoffError;
    await reconcileAssistantMessages().catch((error) => {
        handoffError = error;
        logger.log(`Assistant handoff delivery: ${error.message}`);
    });
    // Keep ordinary schedules and inbox delivery moving if reconciliation fails.
    await enqueueDueAutomations(logger);
    await deliverColleagueMessages().catch((error) =>
        logger.log(`Colleague inbox delivery: ${error.message}`),
    );
    if (handoffError) {
        throw new Error(
            "Assistant handoff delivery failed; pending work will be retried.",
            { cause: handoffError },
        );
    }
}

const consumer = managedWorker(() => {
    const worker = new Worker(
        QUEUE_NAME,
        async (job) => {
            await ensureDbConnection();
            const logger = new Logger(job, queue);
            await runSchedulerTick(logger);
        },
        { connection, autorun: false, concurrency: 1 },
    );

    worker.on("completed", (job) => {
        const logger = new Logger(job, queue);
        logger.log("automation scheduler tick completed");
    });

    worker.on("failed", (job, error) => {
        const logger = new Logger(job, queue);
        logger.log(`automation scheduler tick failed: ${error.message}`);
    });

    return worker;
}, ensureRepeatableJob);

async function close() {
    await consumer.close();
    await queue.close();
}

const automationScheduler = { run: consumer.run, close };

export default automationScheduler;
