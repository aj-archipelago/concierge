import { readProductHelp } from "../../../src/content/productHelp.js";
import { connectToDatabase } from "../../../src/db.mjs";
import { createHash } from "node:crypto";
import User from "../models/user.mjs";
import { requireColleague } from "../utils/colleagues.js";
import {
    readAgentToolsToken,
    runAgentToolOnce,
} from "../utils/agent-tool-capabilities.mjs";
import { executeColleagueTool } from "../utils/colleague-agent-tools.js";

export const runtime = "nodejs";
export async function POST(request) {
    try {
        if (request.headers.has("x-task-endpoint")) {
            const { handlePublishedTask } = await import("./published-task.js");
            return await handlePublishedTask(request);
        }
        const token = request.headers
            .get("authorization")
            ?.replace(/^Bearer /, "");
        const binding = await readAgentToolsToken(token);
        if (!binding)
            return Response.json(
                { error: "Invalid or expired agent capability" },
                { status: 401 },
            );
        const body = await request.json();
        if (binding.skillsOnly && body.tool !== "loadskill")
            return Response.json(
                { error: "This applet can only read skills." },
                { status: 403 },
            );
        await connectToDatabase();
        const user = await User.findById(binding.userId).lean();
        if (!user || user.contextId !== binding.contextId)
            return Response.json(
                { error: "User is unavailable" },
                { status: 403 },
            );
        const entity = await requireColleague(user, binding.entityId);
        // The token binds both identities. A tool cannot replace either one.
        if (body.entityId !== entity.id || body.contextId !== user.contextId)
            return Response.json(
                { error: "Agent identity mismatch" },
                { status: 403 },
            );
        if (body.tool === "assistantreplystatus") {
            if (binding.anchor || !binding.taskId)
                return Response.json({ ready: false });
            const { default: AssistantMessage } = await import(
                "../models/assistant-message.mjs"
            );
            const filter = {
                owner: user._id,
                sourceTaskId: binding.taskId,
                sourceTurn: binding.turn,
                fromEntityId: entity.id,
            };
            const pending = await AssistantMessage.exists({
                ...filter,
                status: "pending",
            });
            return Response.json(
                {
                    ready:
                        !pending && !!(await AssistantMessage.exists(filter)),
                },
                { headers: { "Cache-Control": "no-store" } },
            );
        }
        if (body.tool === "readproducthelp")
            return Response.json(
                {
                    ...readProductHelp(body.args || {}),
                    ...(body.args?.topic === "companion"
                        ? {
                              companion: await (
                                  await import("../utils/companion.js")
                              ).publicCompanionConfiguration(),
                          }
                        : {}),
                    context: {
                        assistantId: entity.id,
                        assistantName: entity.name,
                        personal: entity.kind === "personal",
                        taskId: binding.taskId || null,
                        chatId: binding.chatId || null,
                    },
                },
                { headers: { "Cache-Control": "no-store" } },
            );
        // Google reads always recheck the live account and file permissions.
        // Writes have durable per-user receipts in the connector layer, so
        // they must not use the generic cached read/result path here.
        if (body.tool === "googledrive") {
            const { executeGoogleDriveTool } = await import(
                "../utils/google-drive-tools.mjs"
            );
            return Response.json(
                await executeGoogleDriveTool({
                    user,
                    entity,
                    binding,
                    args: body.args || {},
                }),
                { headers: { "Cache-Control": "no-store" } },
            );
        }
        // Material access and revision checks must run on every call, even if a
        // viewer/editor was revoked after an earlier tool receipt.
        if (
            [
                "manageassistantmaterials",
                "createassistant",
                "loadskill",
                "createskill",
                "editskill",
            ].includes(body.tool)
        )
            return await executeColleagueTool({
                user,
                entity,
                binding,
                tool: body.tool,
                args: body.args || {},
            });
        return await runAgentToolOnce(token, body.callId, () =>
            executeColleagueTool({
                user,
                entity,
                binding,
                tool: body.tool,
                args: body.args || {},
                operationId: createHash("sha256")
                    .update(`${token}:${body.callId}`)
                    .digest("hex"),
            }),
        );
    } catch (error) {
        return Response.json(
            { error: error.message },
            { status: error.status || 500 },
        );
    }
}
