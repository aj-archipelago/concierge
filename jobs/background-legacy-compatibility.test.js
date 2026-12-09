/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Task from "../app/api/models/task.mjs";
import { processWithBackgroundAdmission } from "./background-admission.mjs";

// Database matching is the compatibility boundary under test; Redis admission
// concurrency and lease behavior have their own real-Redis coverage.
const mockRedis = {
    eval: jest.fn(async () => Date.now()),
    zrem: jest.fn(),
};
jest.mock("../app/api/utils/redis.mjs", () => ({
    getRedisConnection: () => mockRedis,
}));
jest.mock("../app/api/utils/task-liveness.mjs", () => ({
    getTaskLiveState: jest.fn(async () => null),
}));
let mongo;
beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(mongo.getUri());
}, 60000);
afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
});
beforeEach(async () => {
    jest.restoreAllMocks();
    await Task.deleteMany({});
});
async function legacyJob(type, fields = {}) {
    const _id = new mongoose.Types.ObjectId();
    const owner = new mongoose.Types.ObjectId();
    // Bypass schema defaults to reproduce an actual pre-release document.
    await Task.collection.insertOne({
        _id,
        owner,
        type,
        status: "pending",
        progress: 0,
        ...fields,
    });
    expect(await Task.collection.findOne({ _id })).not.toHaveProperty(
        "assistantTurn",
    );
    expect((await Task.findById(_id)).assistantTurn).toBe(0);
    return {
        id: String(_id),
        data: { taskId: String(_id), userId: String(owner), type },
    };
}
it.each(["automation-run", "build-digest"])(
    "executes a production-format %s and persists its initial turn",
    async (type) => {
        const job = await legacyJob(type);
        const execute = jest.fn(async () => {
            const claimed = await Task.collection.findOne({
                _id: new mongoose.Types.ObjectId(job.id),
            });
            expect(claimed.assistantTurn).toBe(0);
            expect(claimed.executionStartedAt).toBeInstanceOf(Date);
            await Task.updateOne(
                { _id: job.id },
                { $set: { status: "completed" } },
            );
        });
        await processWithBackgroundAdmission(job, "lock", execute);
        expect(execute).toHaveBeenCalledTimes(1);
        expect((await Task.findById(job.id)).status).toBe("completed");
    },
);
it("marks a started legacy run abandoned without replaying its tools", async () => {
    const job = await legacyJob("automation-run", {
        status: "in_progress",
        executionStartedAt: new Date(),
    });
    const execute = jest.fn();
    await processWithBackgroundAdmission(job, "lock", execute);
    expect(execute).not.toHaveBeenCalled();
    expect((await Task.findById(job.id)).status).toBe("abandoned");
});
it.each(["pending", "in_progress"])(
    "does not alter a continuation advanced after reading a legacy %s run",
    async (status) => {
        const job = await legacyJob("automation-run", { status });
        const update = Task.findOneAndUpdate.bind(Task);
        jest.spyOn(Task, "findOneAndUpdate").mockImplementationOnce(
            async (...args) => {
                await Task.updateOne(
                    { _id: job.id },
                    { $set: { assistantTurn: 1, status: "pending" } },
                );
                return update(...args);
            },
        );
        const execute = jest.fn();
        await processWithBackgroundAdmission(job, "lock", execute);
        expect(execute).not.toHaveBeenCalled();
        const current = await Task.findById(job.id);
        expect(current.status).toBe("pending");
        expect(current.assistantTurn).toBe(1);
        expect(current.executionStartedAt).toBeUndefined();
    },
);
