/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Chat from "../../app/api/models/chat.mjs";
import Task from "../../app/api/models/task.mjs";
import User from "../../app/api/models/user.mjs";
import { readChatMessages } from "../../app/api/chats/message-store.js";
import { executeFileReview } from "../../app/api/utils/file-review.mjs";
import { normalizeTaskForInbox } from "../../app/api/utils/inbox.js";
import { retryTask } from "../../app/api/utils/task-utils.mjs";
import { processReviewStep } from "../tasks/file-review.mjs";

const mockQueue = jest.fn(async (name, data, options) => ({
    id: options.jobId,
}));
const mockQuery = jest.fn();
jest.mock("bullmq", () => ({
    Queue: jest.fn(() => ({ add: (...args) => mockQueue(...args) })),
}));
jest.mock("../../app/api/utils/redis.mjs", () => ({
    getRedisConnection: () => ({
        del: jest.fn(async () => 1),
    }),
}));
jest.mock("../graphql.mjs", () => ({
    QUERIES: { REVIEW_FILE: "analyze", WRITE_FILE_REVIEW: "write" },
    getClient: async () => ({ query: mockQuery }),
}));
jest.mock("../../app/api/utils/media-service-utils.js", () => ({
    checkMediaFile: async ({ blobPath }) => ({
        url: `https://examplefiles.blob.core.windows.net/synthetic/${blobPath}`,
    }),
}));
jest.mock("../../app/api/utils/colleagues.js", () => ({
    requireColleague: async (_user, id) => ({
        id,
        name: "Test assistant",
        kind: "personal",
    }),
}));
let server;
const originalFetch = global.fetch;
beforeAll(async () => {
    server = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(server.getUri());
});
afterAll(async () => {
    global.fetch = originalFetch;
    await mongoose.disconnect();
    await server.stop();
});
test("chat acceptance, queue retries and one real chat delivery share the same saved task", async () => {
    const owner = new mongoose.Types.ObjectId();
    const entity = { id: "synthetic-review-agent" };
    const user = {
        _id: owner,
        contextId: "synthetic-review-owner",
        personalEntityId: entity.id,
    };
    await User.collection.insertOne(user);
    const chat = await Chat.create({
        userId: owner,
        selectedEntityId: entity.id,
        messages: [],
        isPublic: false,
    });
    const binding = {
        chatId: String(chat._id),
        anchor: true,
        sourceMessage: "first-user-message",
    };
    const files = [1, 2, 3, 4].map((i) => `chats/${chat._id}/part-${i}.mov`);
    let failThird = true;
    global.fetch = jest.fn(async () => ({
        ok: true,
        headers: new Headers({ etag: '"original"', "content-length": "0" }),
    }));
    mockQuery.mockImplementation(async ({ query, variables }) => {
        if (query === "write")
            return {
                data: { chat_concierge: { result: "The finished article" } },
            };
        const path = variables.files[0];
        if (path === files[2] && failThird) {
            failThird = false;
            throw Error("synthetic worker interruption");
        }
        return {
            data: { sys_tool_analyzefile: { result: `reviewed ${path}` } },
        };
    });
    const start = () =>
        executeFileReview({
            user,
            entity,
            binding,
            args: { operation: "start", brief: "Write the article", files },
        });
    const [first, retry] = await Promise.all([start(), start()]);
    expect(first.taskId).toBe(retry.taskId);
    expect(await Task.countDocuments({ owner, type: "file-review" })).toBe(1);
    const rawCreated = await Task.collection.findOne({
        _id: new mongoose.Types.ObjectId(first.taskId),
    });
    for (const field of [
        "metadata",
        "data",
        "error",
        "statusText",
        "assistantContext",
        "assistantTeam",
        "assistantOutcome",
    ]) {
        expect(rawCreated?.[field]).not.toBeNull();
    }
    expect("metadata" in rawCreated).toBe(false);
    const work = () => Task.findById(first.taskId).then(processReviewStep);
    await work();
    await work();
    await work();
    await work();
    expect((await Task.findById(first.taskId)).data.notes).toHaveLength(2);
    // Simulate a failed review with an encrypted error string and verify resume unsets it instead of writing null.
    await Task.updateOne(
        { _id: first.taskId },
        { $set: { status: "failed", error: "Temporary failure" } },
    );
    const status = () =>
        executeFileReview({
            user,
            entity,
            binding,
            args: { operation: "resume", taskId: first.taskId },
        });
    expect((await status()).taskId).toBe(first.taskId);
    const rawResumed = await Task.collection.findOne({
        _id: new mongoose.Types.ObjectId(first.taskId),
    });
    expect("error" in rawResumed).toBe(false);
    expect(rawResumed?.statusText).toBe("Resuming saved file review");
    await work();
    await work();
    await work();
    const saved = await Task.findById(first.taskId);
    expect(saved.data.result).toBe("The finished article");
    await work();
    // Recreate the interruption between the chat write and terminal task update.
    await Task.updateOne(
        { _id: saved._id },
        { $set: { status: "in_progress" } },
    );
    await work();
    expect(
        mockQuery.mock.calls
            .filter(([a]) => a.query === "analyze")
            .map(([a]) => a.variables.files[0]),
    ).toEqual([files[0], files[1], files[2], files[2], files[3]]);
    expect(
        mockQuery.mock.calls.filter(([a]) => a.query === "write"),
    ).toHaveLength(1);
    const messages = await readChatMessages(await Chat.findById(chat._id), {
        limit: 10,
    });
    expect(
        messages.messages.filter((m) => m.payload === "The finished article"),
    ).toHaveLength(1);
    expect((await status()).status).toBe("completed");
});

test("unsupported file formats fail immediately without retries and report section counts and retryable=false", async () => {
    const owner = new mongoose.Types.ObjectId();
    const entity = { id: "synthetic-review-agent" };
    const user = {
        _id: owner,
        userId: "synthetic-review-user-2",
        username: "synthetic-review-user-2",
        contextId: "synthetic-review-owner-2",
        personalEntityId: entity.id,
    };
    await User.collection.insertOne(user);
    const chat = await Chat.create({
        userId: owner,
        selectedEntityId: entity.id,
        messages: [],
        isPublic: false,
    });
    const binding = {
        chatId: String(chat._id),
        anchor: true,
        sourceMessage: "unsupported-format-message",
    };
    const files = [
        `chats/${chat._id}/notes.pdf`,
        `chats/${chat._id}/archive.zip`,
    ];
    global.fetch = jest.fn(async () => ({
        ok: true,
        headers: new Headers({ etag: '"v1"', "content-length": "0" }),
    }));
    mockQuery.mockReset();
    mockQuery.mockImplementation(async ({ variables }) => {
        if (variables.files[0].endsWith(".zip")) {
            return {
                data: {
                    sys_tool_analyzefile: {
                        result: JSON.stringify({
                            error: 'UNSUPPORTED_FILE_FORMAT: "archive.zip" (application/zip) cannot be analyzed directly.',
                            unsupportedFormat: true,
                        }),
                    },
                },
            };
        }
        return {
            data: { sys_tool_analyzefile: { result: "reviewed pdf" } },
        };
    });

    const created = await executeFileReview({
        user,
        entity,
        binding,
        args: { operation: "start", brief: "Review pack", files },
    });
    expect(created.stage).toBe("Queued for file review");

    const work = () => Task.findById(created.taskId).then(processReviewStep);
    expect(await work()).toBe(true); // step 0: inspect/plan units
    expect(await work()).toBe(true); // step 1: notes.pdf succeeds
    expect(await work()).toBe(false); // step 2: archive.zip fails immediately (non-retryable)

    const failedReceipt = await executeFileReview({
        user,
        entity,
        binding,
        args: { operation: "status", taskId: created.taskId },
    });
    expect(failedReceipt.status).toBe("failed");
    expect(failedReceipt.retryable).toBe(false);
    expect(failedReceipt.completedSections).toBe(1);
    expect(failedReceipt.totalSections).toBe(2);
    expect(failedReceipt.stage).toContain("Unsupported file format");
    expect(failedReceipt.stage).toContain("archive.zip");
    expect(typeof failedReceipt.lastUpdated).toBe("string");
    const taskDoc = await Task.findById(created.taskId);
    expect(taskDoc.reviewFailures).toBe(1);
    const messages = await readChatMessages(await Chat.findById(chat._id), {
        limit: 10,
    });
    expect(
        messages.messages.filter((m) =>
            String(m.payload || "").includes("Unsupported file format"),
        ),
    ).toHaveLength(1);
    expect(messages.messages[0].payload).toContain("1 of 2 sections saved");
});

test("terminal failure logs sanitized diagnostics, posts one chat notice, and retryTask resumes saved sections", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
        const owner = new mongoose.Types.ObjectId();
        const entity = { id: "synthetic-review-agent" };
        const user = {
            _id: owner,
            userId: "synthetic-review-user-4",
            username: "synthetic-review-user-4",
            contextId: "synthetic-review-owner-4",
            personalEntityId: entity.id,
        };
        await User.collection.insertOne(user);
        const chat = await Chat.create({
            userId: owner,
            selectedEntityId: entity.id,
            messages: [],
            isPublic: false,
        });
        const binding = {
            chatId: String(chat._id),
            anchor: true,
            sourceMessage: "terminal-failure-message",
        };
        const files = [
            `chats/${chat._id}/doc-1.pdf`,
            `chats/${chat._id}/doc-2.pdf`,
        ];
        global.fetch = jest.fn(async () => ({
            ok: true,
            headers: new Headers({ etag: '"v1"', "content-length": "0" }),
        }));
        let failWrite = true;
        mockQuery.mockReset();
        mockQuery.mockImplementation(async ({ query }) => {
            if (query === "write") {
                if (failWrite) {
                    throw new Error(
                        "Gateway timeout https://secret.blob.core.windows.net/ctx/file?sig=secret-token",
                    );
                }
                return {
                    data: { chat_concierge: { result: "Recovered synthesis" } },
                };
            }
            return {
                data: { sys_tool_analyzefile: { result: "section evidence" } },
            };
        });

        const created = await executeFileReview({
            user,
            entity,
            binding,
            args: { operation: "start", brief: "Synthesize docs", files },
        });
        const work = () =>
            Task.findById(created.taskId).then(processReviewStep);

        expect(await work()).toBe(true); // step 0: inspect
        expect(await work()).toBe(true); // step 1: doc-1
        expect(await work()).toBe(true); // step 2: doc-2

        // Normalize inbox payload should omit bulky raw notes while exposing section counts.
        const normalized = normalizeTaskForInbox(
            await Task.findById(created.taskId),
        );
        expect(normalized.data).toBeUndefined();
        expect(normalized.fileReviewProgress).toEqual({
            completedSections: 2,
            totalSections: 2,
        });

        // Exhaust all 3 synthesis retries.
        expect(await work()).toBe(true); // failure 1
        expect(await work()).toBe(true); // failure 2
        expect(await work()).toBe(false); // failure 3 -> terminal failed

        const failedTask = await Task.findById(created.taskId);
        expect(failedTask.status).toBe("failed");
        expect(errorSpy).toHaveBeenCalledWith(
            "File review step failed",
            expect.objectContaining({
                taskId: created.taskId,
                reviewFailures: 3,
                retryable: false,
                completedSections: 2,
                totalSections: 2,
                error: "Gateway timeout [url]",
            }),
        );

        const afterFailure = await readChatMessages(
            await Chat.findById(chat._id),
            { limit: 10 },
        );
        expect(afterFailure.messages).toHaveLength(1);
        expect(afterFailure.messages[0].payload).toContain(
            "2 of 2 sections saved",
        );
        expect(afterFailure.messages[0].payload).toContain("click Retry");

        // Retrying through task-utils (Notifications Retry button) resumes saved sections.
        failWrite = false;
        const retried = await retryTask(failedTask);
        expect(retried.status).toBe("pending");
        expect(retried.reviewGeneration).toBe(1);
        expect(retried.data.notes).toHaveLength(2);

        expect(await work()).toBe(true); // synthesis succeeds
        expect(await work()).toBe(false); // delivered cleanly alongside earlier failure notice

        const afterRecovery = await readChatMessages(
            await Chat.findById(chat._id),
            { limit: 10 },
        );
        expect(
            afterRecovery.messages.filter(
                (m) => m.payload === "Recovered synthesis",
            ),
        ).toHaveLength(1);
    } finally {
        errorSpy.mockRestore();
    }
});

test("retrying an interrupted section replaces stale interruption text with active stage and exposes lastUpdated", async () => {
    const owner = new mongoose.Types.ObjectId();
    const entity = { id: "synthetic-review-agent" };
    const user = {
        _id: owner,
        userId: "synthetic-review-user-3",
        username: "synthetic-review-user-3",
        contextId: "synthetic-review-owner-3",
        personalEntityId: entity.id,
    };
    await User.collection.insertOne(user);
    const chat = await Chat.create({
        userId: owner,
        selectedEntityId: entity.id,
        messages: [],
        isPublic: false,
    });
    const binding = {
        chatId: String(chat._id),
        anchor: true,
        sourceMessage: "stage-refresh-message",
    };
    const files = [
        `chats/${chat._id}/clip-1.mov`,
        `chats/${chat._id}/clip-2.mov`,
    ];
    global.fetch = jest.fn(async () => ({
        ok: true,
        headers: new Headers({ etag: '"v1"', "content-length": "0" }),
    }));
    const observedStages = [];
    let writeSystemPrompt = "";
    let failSecondOnce = true;
    let taskId;
    mockQuery.mockReset();
    mockQuery.mockImplementation(async ({ query, variables }) => {
        const live = await Task.findById(taskId);
        observedStages.push({
            query,
            status: live.status,
            statusText: live.statusText,
        });
        if (query === "write") {
            writeSystemPrompt = variables.chatHistory[0].content[0];
            return {
                data: {
                    chat_concierge: { result: "Final synthesized review" },
                },
            };
        }
        if (variables.files[0].endsWith("clip-2.mov") && failSecondOnce) {
            failSecondOnce = false;
            throw new Error("transient cortex timeout");
        }
        return {
            data: { sys_tool_analyzefile: { result: "section notes" } },
        };
    });

    const created = await executeFileReview({
        user,
        entity,
        binding,
        args: { operation: "start", brief: "Review clips", files },
    });
    taskId = created.taskId;
    const work = () => Task.findById(taskId).then(processReviewStep);

    await work(); // step 0: inspect
    await work(); // step 1: clip-1 succeeds
    await work(); // step 2: clip-2 fails -> pending + interrupted text
    const interrupted = await executeFileReview({
        user,
        entity,
        binding,
        args: { operation: "status", taskId },
    });
    expect(interrupted.status).toBe("pending");
    expect(interrupted.stage).toBe(
        "File review interrupted. Completed sections are saved.",
    );
    expect(typeof interrupted.lastUpdated).toBe("string");

    await work(); // step 2 retry: clip-2 succeeds -> active stage during execution must not say interrupted!
    await work(); // step 3: synthesize -> active stage must say Synthesizing final file review
    await work(); // step 4: deliver

    expect(writeSystemPrompt).toMatch(/do not claim that chat tools/i);
    expect(observedStages).toEqual([
        {
            query: "analyze",
            status: "in_progress",
            statusText: "Reviewing section 1 of 2",
        },
        {
            query: "analyze",
            status: "in_progress",
            statusText: "Reviewing section 2 of 2",
        },
        {
            query: "analyze",
            status: "in_progress",
            statusText: "Reviewing section 2 of 2",
        },
        {
            query: "write",
            status: "in_progress",
            statusText: "Synthesizing final file review",
        },
    ]);

    const listResult = await executeFileReview({
        user,
        entity,
        binding,
        args: { operation: "status" },
    });
    expect(listResult.reviews[0].status).toBe("completed");
    expect(typeof listResult.reviews[0].lastUpdated).toBe("string");
});
