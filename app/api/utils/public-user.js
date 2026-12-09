import { sanitizeMcpServersForClient } from "./mcp-server-config.js";

// Explicit browser contract. New database fields are private by default.
const SELF_FIELDS = [
    "_id",
    "id",
    "userId",
    "username",
    "name",
    "initials",
    "role",
    "aiMemorySelfModify",
    "aiName",
    "agentModel",
    "useCustomEntities",
    "reasoningEffort",
    // MemoryEditor and legacy file routing still need the owner's current key.
    "contextId",
    "contextKey",
    "uploadedDocs",
    "recentChatIds",
    "activeChatId",
    "homeAppletId",
    "homeAppletDirectory",
    "homeItems",
    "homeItemsConfigured",
    "homeItemsDefaultGroupMigrated",
    "homeLegacyDigestsMigrated",
    "apps",
    "sidebarAppsVersion",
    "profilePicture",
    "profilePictureHash",
    "personalEntityId",
    "lastActiveAt",
    "createdAt",
    "updatedAt",
    "tasksWelcomeDismissedAt",
];
const ADMIN_FIELDS = [
    "_id",
    "id",
    "userId",
    "username",
    "name",
    "initials",
    "role",
    "profilePicture",
    "lastActiveAt",
    "createdAt",
    "updatedAt",
];
export function publicUser(user, { admin = false } = {}) {
    if (!user) return null;
    const source = user.toJSON ? user.toJSON() : user;
    const result = {};
    for (const key of admin ? ADMIN_FIELDS : SELF_FIELDS) {
        if (source[key] !== undefined) result[key] = source[key];
    }
    if (!admin && source.mcpServers)
        result.mcpServers = sanitizeMcpServersForClient(source.mcpServers);
    return JSON.parse(JSON.stringify(result));
}
