import Task from "../app/api/models/task.mjs";
import { copyTaskToChatMessage } from "../app/api/utils/task-utils.mjs";
import { clearTaskLive } from "../app/api/utils/task-liveness.mjs";
import { redactSensitiveText } from "../app/api/utils/log-redaction.mjs";
import { withCosmosRetry } from "../app/api/utils/db-retry.mjs";

// BullMQ can fail a stalled job without entering executeTask's catch block.
// Retries and terminal application results must retain their existing state.
export async function reconcileTerminalJobFailure(job, error) {
    if (!job?.id || !job.data?.taskId || (await job.getState()) !== "failed") {
        return null;
    }
    const ownership = {
        _id: job.data.taskId,
        jobId: String(job.id),
        status: { $in: ["pending", "in_progress"] },
    };
    const observed = await withCosmosRetry(() =>
        Task.findOne(ownership).select("_id updatedAt").lean(),
    );
    if (!observed || (await job.getState()) !== "failed") return null;
    const task = await withCosmosRetry(() =>
        Task.findOneAndUpdate(
            {
                ...ownership,
                updatedAt: observed.updatedAt,
            },
            {
                $set: {
                    status: "failed",
                    statusText: redactSensitiveText(
                        error?.message ||
                            job.failedReason ||
                            "Task execution failed",
                    ).slice(0, 2000),
                    lastHeartbeat: new Date(),
                },
            },
            { new: true },
        ),
    );
    if (task) {
        await clearTaskLive(task._id);
        await copyTaskToChatMessage(task);
    }
    return task;
}
