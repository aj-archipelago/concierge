import { createHash } from "node:crypto";
import Chat from "../models/chat.mjs";
import Task from "../models/task.mjs";
import { chatMatchesAssistant, isShared } from "./colleague-chat.js";
import {
    createBackgroundTask,
    getBackgroundTaskId,
    requestProgressQueue,
} from "./tasks.js";
import { checkMediaFile } from "./media-service-utils.js";
import { createChatStorageTarget } from "../../../src/utils/storageTargets.js";
import { getStoredTranscriptionSource } from "../../../src/utils/transcriptionSource.js";
import { withStoragePrincipal } from "./storage-grants.mjs";

const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status });
};

export async function reviewChat(user, entityId, chatId) {
    const chat = await Chat.findOne({ _id: chatId, userId: user._id });
    if (
        !chat ||
        !chatMatchesAssistant(chat, user, entityId) ||
        (await isShared(chat))
    )
        fail("The original private conversation is unavailable.", 403);
    return chat;
}

export function reviewPath(value, chatId) {
    if (typeof value !== "string")
        fail("Use a saved file from this conversation.");
    const stored = getStoredTranscriptionSource(value);
    const path = stored?.blobPath || value;
    if (
        stored?.versioned ||
        !path.startsWith(`chats/${chatId}/`) ||
        /[\\?#%]/.test(path) ||
        [...path].some((c) => c.charCodeAt(0) < 32) ||
        path.split("/").some((s) => !s || s === "." || s === "..")
    ) {
        if (!stored && /^https?:\/\//i.test(value.trim())) {
            fail(
                "Use a saved file from this conversation. External URLs (such as YouTube links) cannot be passed to ReviewFiles; ask the user to upload the file to this chat first.",
            );
        }
        fail("Use a saved file from this conversation.");
    }
    return path;
}

export async function reviewSource(user, chatId, path) {
    const file = await withStoragePrincipal(user, () =>
        checkMediaFile({
            blobPath: reviewPath(path, chatId),
            storageTarget: createChatStorageTarget(user.contextId, chatId),
            fallbackToHash: false,
            ensureBackup: false,
            throwOnError: true,
            signal: AbortSignal.timeout(15000),
        }),
    );
    const url = file?.shortLivedUrl || file?.url;
    if (!url || getStoredTranscriptionSource(url)?.blobPath !== path)
        fail("This saved file is unavailable.", 409);
    const response = await fetch(url, {
        method: "HEAD",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
    });
    const etag = response.headers.get("etag");
    if (!response.ok || !etag)
        fail("Could not verify the saved file version.", 409);
    return {
        path,
        url,
        etag,
        size: Number(response.headers.get("content-length")),
        type: response.headers.get("content-type") || "",
    };
}

function receipt(task) {
    const completedSections = Array.isArray(task.data?.notes)
        ? task.data.notes.length
        : 0;
    const totalSections = Array.isArray(task.data?.units)
        ? task.data.units.length
        : null;
    const updatedTimestamp = task.lastHeartbeat || task.updatedAt || null;
    const lastUpdated =
        updatedTimestamp instanceof Date
            ? updatedTimestamp.toISOString()
            : typeof updatedTimestamp === "string" && updatedTimestamp
              ? updatedTimestamp
              : undefined;
    return {
        taskId: String(task._id),
        title: task.assistantContext?.brief?.slice(0, 120),
        status: task.status,
        progress: task.progress,
        stage:
            task.statusText ||
            (task.status === "pending" ? "Queued for file review" : undefined),
        ...(lastUpdated ? { lastUpdated } : {}),
        ...(totalSections !== null ? { completedSections, totalSections } : {}),
        ...(task.status === "failed"
            ? {
                  retryable: !/unsupported|unavailable|changed/i.test(
                      task.statusText || "",
                  ),
              }
            : {}),
        ...(task.status === "completed" ? { result: task.data?.result } : {}),
    };
}

export async function resumeFileReviewTask(task, filterOverride = {}) {
    if (!task) return null;
    const baseFilter = {
        owner: task.owner,
        type: "file-review",
        _id: task._id,
        ...filterOverride,
    };
    if (!["failed", "abandoned", "cancelled"].includes(task.status)) {
        return task;
    }
    // Save before enqueue. Reconciliation can dispatch the same generation if this process exits.
    const updated = await Task.findOneAndUpdate(
        {
            ...baseFilter,
            status: task.status,
            reviewGeneration: task.reviewGeneration,
        },
        {
            $inc: { reviewGeneration: 1 },
            $set: {
                status: "pending",
                dispatchPending: true,
                executionStartedAt: null,
                statusText: "Resuming saved file review",
                reviewFailures: 0,
            },
            $unset: { error: "" },
        },
        { new: true },
    );
    if (updated) {
        await enqueueFileReview(updated).catch(() => {
            console.warn(
                "File review continuation is awaiting queue dispatch",
                String(updated._id),
            );
        });
        return updated;
    }
    return Task.findOne(baseFilter);
}

export async function executeFileReview({ user, entity, binding, args }) {
    if (!binding?.anchor || !binding.chatId)
        fail("Start a file review in its original chat.", 403);
    const chat = await reviewChat(user, entity.id, binding.chatId);
    const owner = {
        owner: user._id,
        type: "file-review",
        "invokedFrom.chatId": chat._id,
        reviewEntityId: entity.id,
    };
    if (args.operation === "status" && !args.taskId) {
        const tasks = await Task.find(owner)
            .sort({ createdAt: -1 })
            .limit(8)
            .select(
                "_id progress status statusText data lastHeartbeat updatedAt +assistantContext",
            )
            .lean();
        return { reviews: tasks.map(receipt) };
    }
    if (["resume", "status"].includes(args.operation)) {
        if (!/^[a-f0-9]{24}$/i.test(args.taskId || ""))
            fail("A review task ID is required.");
        let task = await Task.findOne({ ...owner, _id: args.taskId });
        if (!task) fail("Review unavailable.", 404);
        if (
            args.operation === "resume" &&
            ["failed", "abandoned", "cancelled"].includes(task.status)
        ) {
            task = await resumeFileReviewTask(task, owner);
        }
        return receipt(task);
    }
    if (
        args.operation !== "start" ||
        typeof args.brief !== "string" ||
        !args.brief.trim() ||
        args.brief.length > 12000 ||
        !Array.isArray(args.files) ||
        !args.files.length ||
        args.files.length > 24
    )
        fail("Supply the brief and up to 24 saved files in order.");
    const paths = [
        ...new Set(
            args.files.map((value) => reviewPath(value, binding.chatId)),
        ),
    ];
    const sourceId =
        binding.sourceMessage ||
        createHash("sha256")
            .update(JSON.stringify([args.brief, paths]))
            .digest("hex");
    const routing = {
        userId: user._id,
        type: "file-review",
        invokedFrom: { source: "chat", chatId: chat._id },
        idempotencyKey: `file-review:${entity.id}:${chat._id}:${sourceId}`,
    };
    const existing = await Task.findOne({
        ...owner,
        _id: getBackgroundTaskId(routing),
    });
    if (existing) return receipt(existing);
    const files = [];
    for (const path of paths) {
        const { etag } = await reviewSource(user, binding.chatId, path);
        files.push({ path, etag });
    }
    const { taskId } = await createBackgroundTask({
        ...routing,
        fileReview: { entityId: entity.id, brief: args.brief.trim(), files },
    });
    return receipt(await Task.findOne({ ...owner, _id: taskId }));
}

export async function enqueueFileReview(task) {
    const jobId = task.reviewGeneration
        ? `${task._id}-review-${task.reviewGeneration}`
        : String(task._id);
    await requestProgressQueue.add(
        "task",
        {
            type: task.type,
            taskId: String(task._id),
            userId: String(task.owner),
            reviewGeneration: task.reviewGeneration || 0,
        },
        {
            jobId,
            priority: 5,
            removeOnComplete: { age: 604800 },
            removeOnFail: { age: 604800 },
        },
    );
    await Task.updateOne(
        {
            _id: task._id,
            reviewGeneration: task.reviewGeneration,
            status: "pending",
        },
        { $set: { jobId, dispatchPending: false } },
    );
}
