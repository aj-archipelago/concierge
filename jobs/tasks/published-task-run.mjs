import { AutomationRunTask } from "./automation-run.mjs";
import TaskPublication from "../../app/api/models/task-publication.js";
import { findAssistantTaskConnections } from "../../app/api/models/assistant-task-connections.js";
import Automation from "../../app/api/models/automation.js";
import User from "../../app/api/models/user.mjs";
import { requireColleague } from "../../app/api/utils/colleagues.js";
import { MAX_TASK_OUTPUT_BYTES } from "../../app/api/utils/task-html-output.mjs";
import { writeAutomationOutputFile } from "../../app/api/automations/utils.js";
import { startScopedTaskRequest } from "../scoped-automation.mjs";
class PublishedTaskRun extends AutomationRunTask {
    get displayName() {
        return "Published Task";
    }
    get isRetryable() {
        return false;
    }
    async startRequest(job) {
        const { userId, metadata } = job.data;
        const endpoint = await TaskPublication.findOne({
            _id: metadata.publicationId,
            automationId: metadata.automationId,
            owner: userId,
            generation: metadata.generation,
        })
            .select("+bridgeToken")
            .lean();
        if (!endpoint) throw new Error("Task publication was removed");
        const [task, user] = await Promise.all([
            Automation.findOne({ _id: endpoint.automationId, owner: userId }),
            User.findById(userId),
        ]);
        if (!task || !user) throw new Error("Published Task is unavailable");
        const assistant = await requireColleague(
            user,
            task.entityId || user.personalEntityId,
            { runnable: true },
        );
        if (endpoint.assistantId !== assistant.id)
            throw new Error(
                "The assigned Assistant has changed. Republish the Task.",
            );
        const assistantBinding = endpoint.assistantConnectorKeys.length
            ? await findAssistantTaskConnections(assistant.id)
            : null;
        return startScopedTaskRequest(job, {
            user,
            task,
            assistant,
            binding: endpoint,
            bindingKind: "endpoint",
            ownerKeys: endpoint.connectorKeys,
            assistantBinding,
            assistantKeys: endpoint.assistantConnectorKeys,
        });
    }
    async handleCompletion(taskId, data, info, metadata) {
        try {
            const result =
                this.accumulators.get(taskId)?.streamingMessage ||
                (typeof data === "string" ? data : data?.result);
            if (typeof result !== "string" || !result.trim())
                throw new Error("Empty published Task result");
            const bytes = Buffer.byteLength(JSON.stringify({ result }));
            if (bytes > MAX_TASK_OUTPUT_BYTES)
                throw new Error("Task output exceeds 2 MiB");
            if (bytes <= 256 * 1024) return { result };
            const user = await User.findById(metadata.userId);
            const resultFilePath = await writeAutomationOutputFile({
                userContextId: user.contextId,
                slug: metadata.automationSlug,
                taskId,
                filename: "result.json",
                content: JSON.stringify({ result }),
                mimeType: "application/json",
            });
            return { resultFilePath };
        } finally {
            this.clearAccumulator(taskId);
        }
    }
    async handleError(taskId, error) {
        this.clearAccumulator(taskId);
        return { error: error.message };
    }
}
export default new PublishedTaskRun();
