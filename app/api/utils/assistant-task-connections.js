import { randomBytes } from "node:crypto";
import AssistantTaskConnections from "../models/assistant-task-connections.js";
import { requireColleague } from "./colleagues.js";

export const hostedConnectionKeys = (user) =>
    Object.entries(user.mcpServers || {})
        .filter(
            ([key, server]) =>
                server &&
                key !== "atlassian_api" &&
                (!server.type || server.type === "streamable-http") &&
                /^https?:\/\//i.test(server.url || ""),
        )
        .map(([key]) => key);

export function selectedConnections(keys, available) {
    if (
        !Array.isArray(keys) ||
        keys.length > 32 ||
        !keys.every((key) => typeof key === "string" && available.includes(key))
    )
        throw Object.assign(new Error("Choose connected hosted services"), {
            status: 400,
        });
    return [...new Set(keys)];
}

export async function manageAssistantTaskConnections(user, id, method, keys) {
    const assistant = await requireColleague(user, id);
    if (!assistant.isOwner)
        throw Object.assign(
            new Error("Only the Assistant owner can manage its connections"),
            { status: 403 },
        );
    const available = hostedConnectionKeys(user);
    if (method === "GET") {
        let binding = null;
        try {
            binding = await AssistantTaskConnections.findOne({
                _id: id,
                owner: user._id,
            }).lean();
        } catch (error) {
            // Cosmos may report NamespaceNotFound before the first account is attached.
            if (error?.code !== 26) throw error;
        }
        return { available, connectorKeys: binding?.connectorKeys || [] };
    }
    const connectorKeys = selectedConnections(keys, available);
    if (connectorKeys.length) {
        await AssistantTaskConnections.updateOne(
            { _id: id, owner: user._id },
            {
                $set: { connectorKeys },
                $setOnInsert: {
                    bridgeToken: randomBytes(32).toString("base64url"),
                },
            },
            { upsert: true },
        );
    } else {
        try {
            await AssistantTaskConnections.deleteOne({
                _id: id,
                owner: user._id,
            });
        } catch (error) {
            if (error?.code !== 26) throw error;
        }
    }
    return { available, connectorKeys };
}
