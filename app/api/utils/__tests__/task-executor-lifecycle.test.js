/** @jest-environment node */
jest.mock("../../models/user.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn() },
}));
jest.mock("../storage-grants.mjs", () => ({ grantsEnabled: () => false }));
jest.mock("../../../../jobs/graphql.mjs", () => ({
    SUBSCRIPTIONS: { REQUEST_PROGRESS: {} },
    getClient: jest.fn(),
}));
jest.mock("../../../../jobs/logger.js", () => ({ Logger: jest.fn() }));
jest.mock("../../../../src/utils/task-loader.mjs", () => ({
    loadTaskDefinition: jest.fn(),
}));
jest.mock("../../models/task.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn(), findOneAndUpdate: jest.fn() },
}));
jest.mock("../assistant-coordination.mjs", () => ({
    parkAssistantTurn: jest.fn(async () => false),
}));
jest.mock("../assistant-teams.mjs", () => ({}));
jest.mock("../assistant-progress.mjs", () => ({}));
jest.mock("../mcp-agent-config.js", () => ({}));
jest.mock("../agent-tool-capabilities.mjs", () => ({}));
jest.mock("../colleagues.js", () => ({
    requireColleague: jest.fn(async () => ({ id: "writer" })),
}));
jest.mock("../colleague-chat.js", () => ({
    getAssistantConversation: jest.fn(async () => ({ chat: { _id: "chat" } })),
    publishColleagueMessage: jest.fn(),
}));
jest.mock("../task-utils.mjs", () => ({
    copyTaskToChatMessage: jest.fn(),
    RESULT_DATA_REQUIRED_TASK_TYPES: new Set(["media-generation"]),
}));
jest.mock("../task-liveness.mjs", () => ({
    clearTaskCancellation: jest.fn(async () => {}),
    clearTaskLive: jest.fn(async () => {}),
    isTaskCancellationRequested: jest.fn(async () => false),
    markTaskLive: jest.fn(async () => {}),
    TASK_LIVE_RENEW_INTERVAL_MS: 30_000,
}));

const { CortexRequestTracker } = require("../task-executor.mjs");
const { loadTaskDefinition } = require("../../../../src/utils/task-loader.mjs");

function tracker(outputType = "image") {
    let observer;
    const client = {
        subscribe: () => ({
            subscribe: (callbacks) => {
                observer = callbacks;
                return { unsubscribe: jest.fn() };
            },
        }),
    };
    const value = new CortexRequestTracker(
        {
            id: "job",
            data: {
                taskId: "task",
                type: "media-generation",
                metadata: { outputType },
            },
        },
        client,
        {},
    );
    value.updateProgress = jest.fn(async (progress) => progress);
    value.updateRequestStatus = jest.fn(async (status, text, data) => ({
        status,
        data,
    }));
    value.isTaskActive = jest.fn(async () => true);
    return {
        value,
        send: (data) => observer.next({ data: { requestProgress: data } }),
    };
}

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

test.each([false, true])(
    "a researched assistant handback completes with one chat delivery (Cosmos rejects citation metadata: %s)",
    async (rejectCitations) => {
        const {
            default: assistant,
        } = require("../../../../jobs/tasks/assistant-run.mjs");
        const { default: Task } = require("../../models/task.mjs");
        const { publishColleagueMessage } = require("../colleague-chat.js");
        const { value } = tracker();
        value.job.data.type = "assistant-run";
        delete value.updateRequestStatus;
        const handback = {
            summary: "Reviewed final copy",
            artifacts: ["draft.md"],
        };
        Task.findById.mockReturnValue({
            select: async () => ({
                owner: "owner",
                assistantOutcome: handback,
            }),
        });
        loadTaskDefinition.mockResolvedValue(assistant);
        const citation = {
            title: "Inquiry",
            url: "https://example.org/inquiry",
        };
        const large = "x".repeat(2 * 1024 * 1024);
        await assistant.handleProgress("task", null, null, null, {
            citations: [{ ...citation, content: large }],
            debug: large,
            hideFromModel: true,
        });
        Task.findOneAndUpdate.mockImplementation(async (_filter, update) => {
            if (rejectCitations && Buffer.byteLength(update.data.tool) > 2048)
                throw new Error("RequestEntityTooLarge (413)");
            return { _id: "task", ...update };
        });
        await value.handleCompletion({}, "task", "done", {});
        const writes = Task.findOneAndUpdate.mock.calls;
        expect(writes).toHaveLength(rejectCitations ? 2 : 1);
        for (const [filter, update] of writes) {
            expect(filter).toMatchObject({
                _id: "task",
                status: {
                    $nin: expect.arrayContaining(["cancelled", "completed"]),
                },
            });
            expect(update.status).toBe("completed");
            expect(update.data).toMatchObject({
                result: handback.summary,
                summary: handback.summary,
                handback,
            });
            const tool = JSON.parse(update.data.tool);
            expect(tool.debug).toBeUndefined();
            expect(tool.hideFromModel).toBe(true);
            expect(tool.citations[0]).toMatchObject(citation);
            expect(Buffer.byteLength(update.data.tool)).toBeLessThan(30_000);
        }
        expect(
            Boolean(
                JSON.parse(writes.at(-1)[1].data.tool).citations[0].content,
            ),
        ).toBe(!rejectCitations);
        expect(publishColleagueMessage).toHaveBeenCalledTimes(1);
        expect(publishColleagueMessage.mock.calls[0][1]).toMatchObject({
            _id: "assistant-result:task",
            message: handback.summary,
        });
    },
);

test("an oversized answer still surfaces the storage error after optional citation data is exhausted", async () => {
    const { default: Task } = require("../../models/task.mjs");
    const { value } = tracker();
    value.job.data.type = "assistant-run";
    delete value.updateRequestStatus;
    const sizeError = new Error("RequestEntityTooLarge (413)");
    Task.findOneAndUpdate.mockRejectedValue(sizeError);
    const data = {
        result: "Full answer",
        summary: "Full answer",
        tool: JSON.stringify({
            citations: [{ title: "Source" }],
            hideFromModel: true,
        }),
    };
    const outcome = value
        .updateRequestStatus("completed", null, data)
        .catch((error) => error);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await outcome).toBe(sizeError);
    const lastWrite = Task.findOneAndUpdate.mock.calls.at(-1)[1];
    expect(lastWrite.data).toEqual({
        ...data,
        tool: JSON.stringify({ hideFromModel: true }),
    });
});

test.each([null, ""])(
    "automation completion with %s response still invokes file publishing",
    async (data) => {
        const { value } = tracker();
        value.job.data.type = "automation-run";
        const saved = {
            summary: "Published from a file",
            result: "<p>Report</p>",
        };
        const handleCompletion = jest.fn(async () => saved);
        loadTaskDefinition.mockResolvedValue({ handleCompletion });
        await value.handleCompletion({}, "task", data, {});
        expect(handleCompletion).toHaveBeenCalledTimes(1);
        expect(value.updateRequestStatus).toHaveBeenCalledWith(
            "completed",
            null,
            saved,
        );
    },
);

test("an automation publishing error marks the task failed, never completed", async () => {
    const { value } = tracker();
    value.job.data.type = "automation-run";
    loadTaskDefinition.mockResolvedValue({
        handleCompletion: async () => ({
            error: "No usable report. Previous output kept.",
        }),
    });
    await value.handleCompletion({}, "task", null, {});
    expect(value.updateRequestStatus).toHaveBeenCalledWith(
        "failed",
        "No usable report. Previous output kept.",
    );
    expect(
        value.updateRequestStatus.mock.calls.some(
            ([status]) => status === "completed",
        ),
    ).toBe(false);
});

test("long provider polling followed by duplicate terminal delivery persists media exactly once", async () => {
    const { value, send } = tracker();
    const saved = {
        mediaItems: [
            { id: "saved-video", url: "https://example.com/saved.mp4" },
        ],
    };
    const handleCompletion = jest.fn(async () => saved);
    loadTaskDefinition.mockResolvedValue({ handleCompletion });
    const running = value.run("request");
    for (let minute = 0; minute < 12; minute++) {
        await jest.advanceTimersByTimeAsync(60_000);
        send({
            info: JSON.stringify({
                provider: "replicate",
                status: "processing",
            }),
        });
        await value.waitForPendingProgressUpdates();
    }
    const completion = {
        progress: 1,
        data: JSON.stringify({ url: "https://example.com/provider.mp4" }),
    };
    send(completion);
    send(completion);
    expect(await running).toEqual(saved);
    await value.waitForPendingProgressUpdates();
    expect(handleCompletion).toHaveBeenCalledTimes(1);
    expect(value.updateRequestStatus).toHaveBeenCalledWith(
        "completed",
        null,
        saved,
    );
    expect(jest.getTimerCount()).toBe(0);
});

test("worker lease heartbeats alone do not hide a stalled provider", async () => {
    const { value } = tracker();
    loadTaskDefinition.mockResolvedValue({});
    const running = value.run("request").catch((error) => error);
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(await running).toBeInstanceOf(Error);
    expect(value.updateRequestStatus).toHaveBeenCalledWith(
        "failed",
        expect.stringMatching(/inactivity|overall deadline/),
    );
    expect(jest.getTimerCount()).toBe(0);
});

test("a video can complete after 25 minutes without intermediate progress and saves once", async () => {
    const { value, send } = tracker("video");
    const saved = { mediaItems: [{ id: "long-video" }] };
    const handleCompletion = jest.fn(async () => saved);
    loadTaskDefinition.mockResolvedValue({ handleCompletion });
    const running = value.run("request");
    await jest.advanceTimersByTimeAsync(25 * 60_000);
    expect(value.settled).toBe(false);
    send({
        progress: 1,
        data: JSON.stringify({ url: "https://example.com/video.mp4" }),
    });
    expect(await running).toEqual(saved);
    expect(handleCompletion).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
});

test("a silent video still fails after 30 minutes", async () => {
    const { value } = tracker("video");
    loadTaskDefinition.mockResolvedValue({});
    const running = value.run("request").catch((error) => error);
    await jest.advanceTimersByTimeAsync(30 * 60_000);
    expect((await running).message).toMatch(/30 minutes of inactivity/);
    expect(jest.getTimerCount()).toBe(0);
});

test("endless video provider progress stops at the 40 minute overall deadline", async () => {
    const { value, send } = tracker("video");
    loadTaskDefinition.mockResolvedValue({});
    const running = value.run("request").catch((error) => error);
    for (let minute = 0; minute < 40; minute++) {
        send({
            info: JSON.stringify({
                provider: "replicate",
                status: "processing",
            }),
        });
        await value.waitForPendingProgressUpdates();
        await jest.advanceTimersByTimeAsync(60_000);
    }
    expect((await running).message).toMatch(/40 minute overall deadline/);
    expect(jest.getTimerCount()).toBe(0);
});

test("endless provider liveness still reaches the overall deadline", async () => {
    const { value, send } = tracker();
    loadTaskDefinition.mockResolvedValue({});
    const running = value.run("request").catch((error) => error);
    for (let minute = 0; minute < 35; minute++) {
        send({
            info: JSON.stringify({
                provider: "replicate",
                status: "processing",
            }),
        });
        await value.waitForPendingProgressUpdates();
        await jest.advanceTimersByTimeAsync(60_000);
    }
    expect(await running).toBeInstanceOf(Error);
    expect(value.updateRequestStatus).toHaveBeenCalledWith(
        "failed",
        expect.stringMatching(/inactivity|overall deadline/),
    );
    expect(jest.getTimerCount()).toBe(0);
});

describe("task startup failure handling", () => {
    const { executeTask } = require("../task-executor.mjs");
    const Task = require("../../models/task.mjs").default;
    const { getClient } = require("../../../../jobs/graphql.mjs");
    const { copyTaskToChatMessage } = require("../task-utils.mjs");
    const jobData = { taskId: "task", type: "automation-run" };
    const job = { id: "queue-job" };
    let document;
    let client;

    beforeEach(() => {
        jest.spyOn(console, "error").mockImplementation(() => {});
        document = { _id: "task", status: "pending", jobId: job.id };
        client = { stop: jest.fn() };
        getClient.mockReset().mockResolvedValue(client);
        loadTaskDefinition.mockReset();
        Task.findOne = jest.fn(() => {
            const promise = Promise.resolve(document);
            promise.select = () => promise;
            return promise;
        });
        Task.findOneAndUpdate = jest.fn(async (filter, update) => {
            if (filter.status?.$nin?.includes(document.status)) return null;
            if (
                filter.$or &&
                !filter.$or.some(({ jobId }) => jobId === document.jobId)
            )
                return null;
            Object.assign(document, update.$set || update);
            return { ...document };
        });
    });
    afterEach(() => jest.restoreAllMocks());

    test("a missing client dependency fails the task and updates its existing chat snapshot", async () => {
        const error = new Error("Cannot find package 'ws'");
        getClient.mockRejectedValue(error);
        await expect(executeTask(jobData, job)).rejects.toBe(error);
        expect(document.status).toBe("failed");
        expect(document.statusText).toContain("Cannot find package 'ws'");
        expect(copyTaskToChatMessage).toHaveBeenCalledWith(
            expect.objectContaining({ status: "failed" }),
        );
        expect(loadTaskDefinition).not.toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
    });

    test.each(["completed", "cancelled", "failed"])(
        "startup failure preserves a %s task",
        async (status) => {
            document.status = status;
            getClient.mockRejectedValue(new Error("Client unavailable"));
            await expect(executeTask(jobData, job)).rejects.toThrow(
                "Client unavailable",
            );
            expect(document.status).toBe(status);
            expect(copyTaskToChatMessage).not.toHaveBeenCalled();
        },
    );

    test("startup failure preserves a task owned by a newer queue job", async () => {
        document.jobId = "newer-job";
        getClient.mockRejectedValue(new Error("Client unavailable"));
        await expect(executeTask(jobData, job)).rejects.toThrow(
            "Client unavailable",
        );
        expect(document.status).toBe("pending");
        expect(copyTaskToChatMessage).not.toHaveBeenCalled();
    });

    test("an import failure fails the task and releases its heartbeat and client", async () => {
        const error = new Error("Task module unavailable");
        loadTaskDefinition.mockRejectedValue(error);
        await expect(executeTask(jobData, job)).rejects.toBe(error);
        expect(document.status).toBe("failed");
        expect(document.statusText).toContain(error.message);
        expect(client.stop).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    });

    test("a terminal task never starts work and releases its client", async () => {
        document.status = "completed";
        await executeTask(jobData, job);
        expect(loadTaskDefinition).not.toHaveBeenCalled();
        expect(client.stop).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    });

    test("cancellation before startup releases its client", async () => {
        document.status = "cancelled";
        const cancelRequest = jest.fn();
        loadTaskDefinition.mockResolvedValue({ cancelRequest });
        await executeTask(jobData, job);
        expect(cancelRequest).toHaveBeenCalledWith("task", client);
        expect(client.stop).toHaveBeenCalledTimes(1);
        expect(document.status).toBe("cancelled");
        expect(jest.getTimerCount()).toBe(0);
    });

    test("database failure does not replace the original startup error", async () => {
        const error = new Error("Client unavailable");
        getClient.mockRejectedValue(error);
        Task.findOneAndUpdate.mockRejectedValue(
            new Error("Database unavailable"),
        );
        await expect(executeTask(jobData, job)).rejects.toBe(error);
    });

    test.each(["replicate-p-video-avatar", undefined])(
        "a redelivered Replicate task reuses its recorded Cortex request (model %s)",
        async (model) => {
            Object.assign(document, {
                status: "in_progress",
                cortexRequestId: "original",
                progress: 0.6,
            });
            const startRequest = jest.fn();
            loadTaskDefinition.mockResolvedValue({ startRequest });
            const run = jest
                .spyOn(CortexRequestTracker.prototype, "run")
                .mockImplementation(async function () {
                    this.cleanup();
                });
            try {
                await executeTask(
                    {
                        ...jobData,
                        type: "media-generation",
                        metadata: { model },
                    },
                    job,
                );
                expect(run).toHaveBeenCalledWith("original");
                expect(startRequest).not.toHaveBeenCalled();
            } finally {
                run.mockRestore();
            }
        },
    );

    test("synchronous completion releases its heartbeat and client", async () => {
        const startRequest = jest.fn().mockResolvedValue(null);
        loadTaskDefinition.mockResolvedValue({ startRequest });
        await executeTask(jobData, job);
        expect(startRequest).toHaveBeenCalledTimes(1);
        expect(document.status).toBe("completed");
        expect(client.stop).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    });
});

test.each([false, true])(
    "a silent Replicate task saves its original output once (concurrent live delivery: %s)",
    async (concurrent) => {
        const { value, send } = tracker("video");
        value.job.data.metadata.model = "replicate-p-video-avatar";
        const output = "https://example.invalid/finished.mp4";
        value.client.query = jest.fn(async () => ({
            data: {
                media_recover_prediction: {
                    result: JSON.stringify({ status: "succeeded", output }),
                },
            },
        }));
        const handleCompletion = jest.fn(async () => ({ url: output }));
        loadTaskDefinition.mockResolvedValue({ handleCompletion });
        const done = value.run("original-request");
        value.lastMediaProgressAt = Date.now() - 61_000;
        const reading = value.reconcileMediaPrediction("original-request");
        if (concurrent) send({ progress: 1, data: JSON.stringify({ output }) });
        await reading;
        await done;
        expect(value.client.query.mock.calls[0][0].variables).toEqual({
            originalRequestId: "original-request",
        });
        expect(handleCompletion).toHaveBeenCalledTimes(1);
    },
);
