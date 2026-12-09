/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Task from "../app/api/models/task.mjs";
import { processWithBackgroundAdmission } from "./background-admission.mjs";

const mockAdd = jest.fn();
const mockGetJob = jest.fn();
const mockLive = jest.fn(async () => null);
const mockClearCancellation = jest.fn();
const mockRedis = {
    eval: jest.fn(async () => Date.now()),
    zrem: jest.fn(),
    zadd: jest.fn(),
};
jest.mock("bullmq", () => ({
    ...jest.requireActual("bullmq"),
    Queue: jest.fn(() => ({
        add: (...args) => mockAdd(...args),
        getJob: (...args) => mockGetJob(...args),
    })),
}));
jest.mock("../app/api/utils/redis.mjs", () => ({
    getRedisConnection: () => mockRedis,
}));
jest.mock("../app/api/utils/task-liveness.mjs", () => ({
    getTaskLiveState: (...args) => mockLive(...args),
    clearTaskCancellation: (...args) => mockClearCancellation(...args),
}));
let mongo, jobs, retryTask, enqueueAssistantContinuation;
beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(mongo.getUri());
    ({ retryTask } = await import("../app/api/utils/task-utils.mjs"));
    ({ enqueueAssistantContinuation } = await import(
        "../app/api/utils/tasks.js"
    ));
}, 60000);
afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});
beforeEach(async () => {
    jest.clearAllMocks();
    await Task.deleteMany({});
    jobs = new Map();
    mockLive.mockResolvedValue(null);
    mockRedis.eval.mockResolvedValue(Date.now());
    mockAdd.mockImplementation(async (_name, data, options = {}) => {
        const id = options.jobId || `generated-${jobs.size}`;
        if (!jobs.has(id))
            jobs.set(id, {
                id,
                data,
                moveToDelayed: jest.fn(),
                getState: async () => "waiting",
            });
        return jobs.get(id);
    });
    mockGetJob.mockImplementation(async (id) => jobs.get(id));
});
async function failedTask(extra = {}) {
    const _id = new mongoose.Types.ObjectId(),
        owner = new mongoose.Types.ObjectId();
    await Task.collection.insertOne({
        _id,
        owner,
        type: "automation-run",
        status: "failed",
        jobId: String(_id),
        executionStartedAt: new Date(0),
        error: "Previous failure",
        metadata: { outputAttemptIds: ["previous"], automationId: "saved" },
        data: { result: "Saved work" },
        assistantExecutions: [`${_id}:0`],
        ...extra,
    });
    jobs.set(String(_id), {
        id: String(_id),
        data: {
            taskId: String(_id),
            userId: String(owner),
            type: "automation-run",
            metadata: { automationId: "saved" },
        },
        getState: async () => "failed",
        retry: jest.fn(),
    });
    return Task.findById(_id);
}
const finish = (taskId) =>
    Task.findByIdAndUpdate(taskId, { status: "completed" });

it("claims an explicit legacy retry before a fast worker picks it up, preserving saved work and budgets", async () => {
    const task = await failedTask();
    const add = mockAdd.getMockImplementation();
    const execute = jest.fn(async () => finish(task._id));
    mockAdd.mockImplementationOnce(async (...args) => {
        const job = await add(...args);
        await processWithBackgroundAdmission(job, "lock", execute);
        return job;
    });
    await retryTask(task);
    const current = await Task.findById(task._id);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(current.status).toBe("completed");
    expect(current.assistantTurn).toBe(1);
    expect(current.error).toBe("");
    expect(current.data).toEqual(task.data);
    expect(current.assistantExecutions).toEqual(task.assistantExecutions);
    expect(current.metadata.outputAttemptIds).toEqual(["previous"]);
    expect(jobs.get(String(task._id)).retry).not.toHaveBeenCalled();
});

it("coalesces simultaneous retries and fences old queue receipts from the new turn", async () => {
    const task = await failedTask();
    await Promise.all([retryTask(task), retryTask(task)]);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    const current = await Task.findById(task._id);
    expect(current.status).toBe("pending");
    expect(current.assistantTurn).toBe(1);
    expect(current.executionStartedAt).toBeNull();
    const execute = jest.fn();
    await processWithBackgroundAdmission(
        jobs.get(String(task._id)),
        "lock",
        execute,
    );
    expect(execute).not.toHaveBeenCalled();
    expect((await Task.findById(task._id)).status).toBe("pending");
});

it("recovers an ambiguous enqueue through the existing continuation outbox without a second attempt", async () => {
    const task = await failedTask();
    const add = mockAdd.getMockImplementation();
    mockAdd.mockImplementationOnce(async (...args) => {
        await add(...args);
        throw new Error("Lost acknowledgement");
    });
    await expect(retryTask(task)).rejects.toThrow("Lost acknowledgement");
    const current = await Task.findById(task._id);
    expect(current.status).toBe("pending");
    expect(current.assistantTurn).toBe(1);
    await enqueueAssistantContinuation(current);
    expect(jobs.size).toBe(2); // previous receipt plus one new turn
    expect(mockAdd.mock.calls[1][2].jobId).toBe(mockAdd.mock.calls[0][2].jobId);
});

it.each(["live", "active"])(
    "does not retry a task whose old worker is still %s",
    async (state) => {
        const task = await failedTask();
        if (state === "live")
            mockLive.mockResolvedValue({ status: "in_progress" });
        else jobs.get(String(task._id)).getState = async () => "active";
        await expect(retryTask(task)).rejects.toThrow(/still|running|finish/i);
        expect(mockAdd).not.toHaveBeenCalled();
        expect(mockClearCancellation).not.toHaveBeenCalled();
        expect((await Task.findById(task._id)).status).toBe("failed");
    },
);

it("retains the assignment turn limit for an explicit retry", async () => {
    const task = await failedTask({ assistantTurn: 31 });
    await expect(retryTask(task)).rejects.toThrow(/32.turn|limit/i);
    expect(mockAdd).not.toHaveBeenCalled();
});

it("reconstructs an expired queue receipt from the saved task metadata", async () => {
    const task = await failedTask();
    jobs.clear();
    await retryTask(task);
    expect(jobs.size).toBe(1);
    const [job] = jobs.values();
    expect(job.data.metadata.outputAttemptIds).toEqual(["previous"]);
    expect(String(job.data.taskId)).toBe(String(task._id));
});

it("leaves the retry pending while the previous remote execution is quarantined", async () => {
    const task = await failedTask();
    const current = await retryTask(task);
    mockRedis.eval.mockResolvedValueOnce(0);
    const job = jobs.get(current.jobId),
        execute = jest.fn();
    await expect(
        processWithBackgroundAdmission(job, "lock", execute),
    ).rejects.toThrow();
    expect(job.moveToDelayed).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
    const waiting = await Task.findById(task._id);
    expect(waiting.status).toBe("pending");
    expect(waiting.executionStartedAt).toBeNull();
});

it("does not replay an assistant handoff through the generic retry endpoint", async () => {
    const task = await failedTask({ type: "assistant-run" });
    await expect(retryTask(task)).rejects.toThrow(/handoff/);
    expect(mockAdd).not.toHaveBeenCalled();
    expect((await Task.findById(task._id)).status).toBe("failed");
});
