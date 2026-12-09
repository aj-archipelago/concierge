import { createHash, timingSafeEqual } from "node:crypto";
import { connectToDatabase } from "../../../src/db.mjs";
import TaskPublication from "../models/task-publication.js";
import Automation from "../models/automation.js";
import Task from "../models/task.mjs";
import User from "../models/user.mjs";
import { createBackgroundTask, getBackgroundTaskId } from "../utils/tasks.js";
import { readTaskOutputFile } from "../utils/task-html-output.mjs";
import { createAutomationStorageTarget } from "../../../src/utils/storageTargets.js";

const digest = (value) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
const reply = (body, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function handlePublishedTask(request) {
    const authorization = request.headers.get("authorization") || "";
    const id = request.headers.get("x-task-endpoint") || "";
    if (
        !/^[a-f0-9]{64}$/.test(id) ||
        !/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization)
    )
        return reply({ error: "Unauthorized" }, 401);
    await connectToDatabase();
    let endpoint = null;
    try {
        endpoint = await TaskPublication.findById(id)
            .select("+bridgeToken")
            .lean();
    } catch (error) {
        // Cosmos may report NamespaceNotFound before the first publication.
        if (error?.code !== 26) throw error;
    }
    if (
        !endpoint ||
        !timingSafeEqual(
            Buffer.from(authorization.slice(7)),
            Buffer.from(endpoint.bridgeToken),
        )
    )
        return reply({ error: "Endpoint unavailable" }, 403);
    const {
        action,
        receipt,
        text = "",
        promptNames = [],
    } = await request.json();
    if (
        !["start", "status"].includes(action) ||
        !/^[a-f0-9]{64}$/.test(receipt) ||
        typeof text !== "string" ||
        Buffer.byteLength(text) > 256 * 1024 ||
        !Array.isArray(promptNames) ||
        promptNames.length > 128 ||
        !promptNames.every((n) => typeof n === "string" && n.length <= 512)
    )
        return reply({ error: "Invalid Task request" }, 400);
    const automation = await Automation.findOne({
        _id: endpoint.automationId,
        owner: endpoint.owner,
    }).lean();
    if (!automation)
        return reply({ error: "Published Task is unavailable" }, 410);
    const job = {
        type: "published-task-run",
        userId: endpoint.owner,
        idempotencyKey: digest([endpoint._id, receipt]),
        invokedFrom: { source: "automation" },
    };
    const fingerprint = digest([text, promptNames]);
    if (action === "start") {
        await createBackgroundTask({
            ...job,
            metadata: {
                automationId: String(automation._id),
                automationSlug: automation.slug,
                publicationId: id,
                generation: endpoint.generation,
                trigger: "api",
                text,
                promptNames,
                fingerprint,
            },
            automation: {
                automationId: automation._id,
                trigger: "api",
                scheduledFor: new Date(),
            },
        });
    }
    const run = await Task.findOne({
        _id: getBackgroundTaskId(job),
        owner: endpoint.owner,
        type: job.type,
        automationRefId: automation._id,
    }).lean();
    if (!run || run.metadata?.generation !== endpoint.generation)
        return reply({ error: "Unknown Task invocation" }, 404);
    if (run.metadata.fingerprint !== fingerprint)
        return reply(
            { error: "Request ID already used with different inputs" },
            409,
        );
    if (run.status !== "completed") return reply({ status: run.status });
    if (run.outputExpiredAt)
        return reply({ error: "Task output expired" }, 410);
    let result = run.data?.result;
    if (run.data?.resultFilePath) {
        const path = `automations/${run.metadata.automationSlug}/outputs/${run._id}/result.json`;
        if (run.data.resultFilePath !== path)
            throw new Error("Invalid published result path");
        const user = await User.findById(endpoint.owner);
        const saved = await readTaskOutputFile(
            path,
            createAutomationStorageTarget(user.contextId),
            user,
        );
        if (!saved) return reply({ error: "Task output unavailable" }, 503);
        result = JSON.parse(saved).result;
    }
    if (typeof result !== "string")
        return reply({ error: "Task output unavailable" }, 503);
    return reply({ status: "completed", result });
}
