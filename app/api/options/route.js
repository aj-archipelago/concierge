import {
    fetchAppletModelMetadata,
    findAllowedModel,
    resolveAppletReasoningEffort,
} from "../applet/model-utils.js";
import { getCurrentUser } from "../utils/auth.js";
import mongoose from "mongoose";
import { getClient, SYS_ENTITY_UPDATE } from "../utils/cortex-client.js";

export async function POST(req) {
    try {
        const user = await getCurrentUser(false);
        if (!user)
            return Response.json(
                { error: "Authentication required" },
                { status: 401 },
            );
        const body = await req.json();
        // Older clients send identity fields. They may confirm, never select,
        // the signed-in principal or change the memory/storage namespace.
        if (
            (body.userId !== undefined && body.userId !== user.userId) ||
            (body.contextId !== undefined && body.contextId !== user.contextId)
        ) {
            return Response.json(
                { error: "Cannot change account identity" },
                { status: 403 },
            );
        }

        const {
            aiMemorySelfModify,
            aiName,
            agentModel,
            useCustomEntities,
            reasoningEffort: requestedReasoningEffort,
        } = body;

        if (!mongoose.connection.readyState) {
            throw new Error("Database is not connected");
        }

        if (user) {
            let reasoningEffort = requestedReasoningEffort;
            if (reasoningEffort !== undefined && reasoningEffort !== null) {
                const metadata = await fetchAppletModelMetadata(getClient());
                const model = findAllowedModel(
                    metadata,
                    agentModel || user.agentModel || metadata.defaultModel,
                );
                reasoningEffort = model
                    ? resolveAppletReasoningEffort(model, reasoningEffort)
                    : null;
                if (!reasoningEffort)
                    return Response.json(
                        {
                            error: "Invalid reasoning effort for the selected model",
                        },
                        { status: 400 },
                    );
            }
            if (aiMemorySelfModify !== undefined) {
                user.aiMemorySelfModify = aiMemorySelfModify;
            }
            if (aiName !== undefined) {
                user.aiName = aiName;
                if (user.personalEntityId) {
                    try {
                        const client = getClient();
                        await client.query({
                            query: SYS_ENTITY_UPDATE,
                            variables: {
                                entityId: user.personalEntityId,
                                contextId: user.contextId,
                                name: aiName,
                            },
                            fetchPolicy: "network-only",
                        });
                    } catch (error) {
                        console.warn(
                            "Failed to sync aiName to Cortex entity:",
                            error?.message,
                        );
                    }
                }
            }
            if (agentModel !== undefined) {
                user.agentModel = agentModel;
            }
            if (useCustomEntities !== undefined) {
                user.useCustomEntities = useCustomEntities;
            }
            if (reasoningEffort !== undefined) {
                user.reasoningEffort = reasoningEffort;
                if (user.personalEntityId) {
                    try {
                        const client = getClient();
                        await client.query({
                            query: SYS_ENTITY_UPDATE,
                            variables: {
                                entityId: user.personalEntityId,
                                contextId: user.contextId,
                                reasoningEffort,
                            },
                            fetchPolicy: "network-only",
                        });
                    } catch (error) {
                        console.warn(
                            "Failed to sync reasoningEffort to Cortex entity:",
                            error?.message,
                        );
                    }
                }
            }
            await user.save();
            return Response.json({ status: "success" });
        } else {
            throw new Error("User not found");
        }
    } catch (error) {
        console.error(
            error?.response?.data?.errors ||
                error?.response?.data?.error ||
                error?.response?.data ||
                error?.toString(),
        );
        return Response.json(
            {
                error: JSON.stringify(
                    error?.response?.data?.errors ||
                        error?.response?.data?.error ||
                        error?.response?.data ||
                        error?.toString(),
                ),
            },
            { status: 500 },
        );
    }
}

export const dynamic = "force-dynamic"; // defaults to auto
