/** @jest-environment node */
import Task from "../app/api/models/task.mjs";
import { copyTaskToChatMessage } from "../app/api/utils/task-utils.mjs";
import { clearTaskLive } from "../app/api/utils/task-liveness.mjs";
import { reconcileTerminalJobFailure } from "./task-failure-reconciliation.mjs";

jest.mock("../app/api/models/task.mjs", () => ({
    __esModule: true,
    default: { findOne: jest.fn(), findOneAndUpdate: jest.fn() },
}));
jest.mock("../app/api/utils/task-utils.mjs", () => ({
    copyTaskToChatMessage: jest.fn(),
}));
jest.mock("../app/api/utils/task-liveness.mjs", () => ({
    clearTaskLive: jest.fn(),
}));
const observedAt = new Date("2026-11-02T06:00:00Z");
beforeEach(() => {
    jest.clearAllMocks();
    Task.findOne.mockReturnValue({
        select: () => ({
            lean: async () => ({ _id: "task-1", updatedAt: observedAt }),
        }),
    });
});

const makeJob = (state = "failed") => ({
    id: "queue-1",
    data: { taskId: "task-1" },
    getState: jest.fn().mockResolvedValue(state),
});

it("persists a stalled terminal failure and removes its stale live status", async () => {
    const task = {
        _id: "task-1",
        status: "failed",
        cortexRequestId: "retained",
    };
    Task.findOneAndUpdate.mockResolvedValue(task);
    await reconcileTerminalJobFailure(
        makeJob(),
        new Error("job stalled more than allowable limit"),
    );
    expect(Task.findOneAndUpdate).toHaveBeenCalledWith(
        {
            _id: "task-1",
            jobId: "queue-1",
            status: { $in: ["pending", "in_progress"] },
            updatedAt: observedAt,
        },
        {
            $set: {
                status: "failed",
                statusText: "job stalled more than allowable limit",
                lastHeartbeat: expect.any(Date),
            },
        },
        { new: true },
    );
    expect(clearTaskLive).toHaveBeenCalledWith("task-1");
    expect(copyTaskToChatMessage).toHaveBeenCalledWith(task);
});

it.each(["active", "delayed", "waiting", "completed"])(
    "does not fail a job in %s",
    async (state) => {
        await reconcileTerminalJobFailure(
            makeJob(state),
            new Error("retrying"),
        );
        expect(Task.findOneAndUpdate).not.toHaveBeenCalled();
    },
);

it("does not clear a newer attempt or overwrite an already completed result", async () => {
    Task.findOneAndUpdate.mockResolvedValue(null);
    expect(
        await reconcileTerminalJobFailure(makeJob(), new Error("stalled")),
    ).toBeNull();
    expect(clearTaskLive).not.toHaveBeenCalled();
    expect(copyTaskToChatMessage).not.toHaveBeenCalled();
});
