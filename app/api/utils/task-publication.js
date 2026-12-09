import { createHash, randomBytes } from "node:crypto";
import config from "../../../config";
import { findAutomationForUser } from "../automations/utils.js";
import User from "../models/user.mjs";
import TaskPublication from "../models/task-publication";
import { findAssistantTaskConnections } from "../models/assistant-task-connections.js";
import { requireColleague } from "./colleagues.js";
import {
    hostedConnectionKeys,
    selectedConnections,
} from "./assistant-task-connections.js";
import Workspace from "../models/workspace";
import Pathway from "../models/pathway.js";

const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status });
};
export const endpointId = (publisher, name) =>
    createHash("sha256")
        .update(JSON.stringify([publisher.toLowerCase(), name]))
        .digest("hex");

function describeEndpoint({
    publisher,
    pathwayName,
    connectorKeys,
    assistantConnectorKeys,
}) {
    const publicUrl = config.global.getPublicGraphQLEndpoint(
        process.env.CORTEX_GRAPHQL_API_URL || "http://localhost:4000/graphql",
    );
    // Share the API address without placing configured credentials in chat or UI.
    const url = new URL(publicUrl);
    return {
        publisher,
        pathwayName,
        connectorKeys,
        assistantConnectorKeys,
        url: url.origin + url.pathname,
        query: `query RunTask($text: String) {\n  executeWorkspace(userId: ${JSON.stringify(publisher)}, pathwayName: ${JSON.stringify(pathwayName)}, text: $text) { result errors resultData }\n}`,
    };
}

export async function manageTaskPublication(
    user,
    automationId,
    method,
    body = {},
) {
    const task = await findAutomationForUser(automationId, user._id);
    if (!task) fail("Task not found", 404);
    const owner = user._id;
    const assignedId = task.entityId || user.personalEntityId;
    let assistantConnectorKeys = [];
    if (method !== "DELETE" && assignedId) {
        try {
            await requireColleague(user, assignedId);
            const attached = await findAssistantTaskConnections(assignedId);
            assistantConnectorKeys = attached?.connectorKeys || [];
        } catch (error) {
            // The owner can still list and remove endpoints after losing Assistant access.
            if (method !== "GET" || ![403, 404].includes(error.status))
                throw error;
        }
    }
    if (method === "GET") {
        let endpoints = [];
        try {
            endpoints = await TaskPublication.find({
                owner,
                automationId: task._id,
            })
                .select(
                    "publisher pathwayName connectorKeys assistantConnectorKeys",
                )
                .lean();
        } catch (error) {
            // Cosmos may report NamespaceNotFound before the first publication.
            if (error?.code !== 26) throw error;
        }
        const connectors = hostedConnectionKeys(user);
        const workspaces = await Workspace.find({ owner, published: true })
            .select("pathway")
            .populate({ path: "pathway", select: "name", model: Pathway })
            .lean();
        return {
            endpoints: endpoints.map(describeEndpoint),
            assistantConnectorKeys,
            connectors,
            workspaces: workspaces.map((w) => w.pathway?.name).filter(Boolean),
        };
    }
    const publisher = (user.username || String(owner)).toLowerCase();
    const name = body?.pathwayName;
    if (
        typeof name !== "string" ||
        !name.trim() ||
        name.trim() !== name ||
        name.length > 128 ||
        Array.from(name).some(
            (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
        )
    )
        fail("Invalid pathway name");
    const _id = endpointId(publisher, name);
    if (method === "DELETE") {
        try {
            await TaskPublication.deleteOne({
                _id,
                owner,
                automationId: task._id,
            });
        } catch (error) {
            if (error?.code !== 26) throw error;
        }
        return { unpublished: true };
    }

    // Workspace namespaces are case-insensitive, while older usernames may be case-sensitive.
    // Ignore same-userId race duplicates and dormant legacy accounts that do not own published Workspaces.
    const conflictingUsers = await User.find({
        _id: { $ne: owner },
        ...(user.userId ? { userId: { $ne: user.userId } } : {}),
        username: new RegExp(
            "^" + publisher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
            "i",
        ),
    })
        .select("_id")
        .lean();
    if (conflictingUsers.length > 0) {
        const conflictingIds = conflictingUsers.map((entry) => entry._id);
        const hasPublishedWorkspace = await Workspace.exists({
            owner: { $in: conflictingIds },
            published: true,
        });
        if (hasPublishedWorkspace)
            fail("This publisher name belongs to multiple accounts", 409);
    }
    if (!assignedId) fail("The assigned Assistant is unavailable", 409);
    const attachedKeys = selectedConnections(
        body.assistantConnectorKeys ?? assistantConnectorKeys,
        assistantConnectorKeys,
    );
    const connectorKeys = selectedConnections(
        body.connectorKeys ?? [],
        hostedConnectionKeys(user),
    );
    if (connectorKeys.some((key) => attachedKeys.includes(key)))
        fail("Choose one connection for each service");
    try {
        await TaskPublication.updateOne(
            { _id, owner, automationId: task._id },
            {
                $set: {
                    connectorKeys,
                    ownerContextId: user.contextId,
                    assistantId: assignedId,
                    assistantConnectorKeys: attachedKeys,
                },
                $setOnInsert: {
                    publisher,
                    pathwayName: name,
                    generation: randomBytes(16).toString("hex"),
                    bridgeToken: randomBytes(32).toString("base64url"),
                },
            },
            { upsert: true },
        );
    } catch (error) {
        if (error.code === 11000)
            fail("Another Task already uses this endpoint", 409);
        throw error;
    }
    return describeEndpoint({
        publisher,
        pathwayName: name,
        connectorKeys,
        assistantConnectorKeys: attachedKeys,
    });
}
