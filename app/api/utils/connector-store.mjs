import { createHash, randomBytes } from "node:crypto";
import Connection from "../models/connector-connection.mjs";
import { getRedisConnection } from "./redis.mjs";

export const connectorError = (code, status = 400) =>
    Object.assign(new Error(code), { code, status });

export function requireConnectorUser(user) {
    if (
        !user?._id ||
        !user.contextId ||
        ["anonymous", "nodb"].includes(user.userId)
    )
        throw connectorError("connector_unauthorized", 401);
}

export const connectionId = (userId, provider) =>
    createHash("sha256").update(`${userId}:${provider}`).digest("hex");

// Serialize refresh, consent callbacks, changes in access, and disconnects
// across web replicas/workers. Always reload after acquiring the lease.
export async function withConnectorConnection(
    user,
    provider,
    action,
    redis = getRedisConnection(),
) {
    requireConnectorUser(user);
    const id = connectionId(user._id, provider);
    const key = `connector-lock:${id}`;
    const lease = randomBytes(24).toString("hex");
    const deadline = Date.now() + 10000;
    while (!(await redis.set(key, lease, "EX", 120, "NX"))) {
        if (Date.now() >= deadline) throw connectorError("connector_busy", 409);
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    try {
        const connection =
            (await Connection.findById(id)) ||
            new Connection({
                _id: id,
                userId: String(user._id),
                provider,
            });
        return await action(connection);
    } finally {
        await redis.eval(
            'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end',
            1,
            key,
            lease,
        );
    }
}

export async function saveConnection(connection) {
    connection.markModified("credentials");
    connection.markModified("settings");
    await connection.save();
}

export function connectorAccess(settings = {}, entityId) {
    const access =
        settings.assistants?.[entityId] ?? settings.defaultAccess ?? "edit";
    return ["none", "read", "edit", "share"].includes(access) ? access : "none";
}

export function assertConnectorAccess(settings, entityId, level = "read") {
    const access = connectorAccess(settings, entityId);
    const ranks = { none: 0, read: 1, edit: 2, share: 3 };
    if (ranks[access] < ranks[level])
        throw connectorError("connector_access_denied", 403);
}
