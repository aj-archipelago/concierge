import User from "../models/user.mjs";
import { saveConnection, withConnectorConnection } from "./connector-store.mjs";

// Keep direct Jira API credentials outside the MCP settings object. MCP saves
// replace that entire encrypted object, sometimes using an older user snapshot.
export function saveAtlassianApiGrant(user, grant) {
    return withConnectorConnection(
        user,
        "atlassian_api",
        async (connection) => {
            connection.credentials = grant;
            connection.settings = {};
            await saveConnection(connection);
        },
    );
}

export function disconnectAtlassianApiGrant(user) {
    return withConnectorConnection(
        user,
        "atlassian_api",
        async (connection) => {
            connection.credentials = {};
            // An older replica or in-flight Settings save may still have the alias.
            connection.settings = { disconnected: true };
            await saveConnection(connection);
        },
    );
}

export function withAtlassianApiGrant(user, use) {
    return withConnectorConnection(
        user,
        "atlassian_api",
        async (connection) => {
            const save = async (grant) => {
                connection.credentials = grant;
                await saveConnection(connection);
            };
            let grant = connection.credentials;
            if (!grant?.headers && !connection.settings?.disconnected) {
                const current = await User.findById(user._id).select(
                    "mcpServers",
                );
                const legacy = [
                    current?.mcpServers?.atlassian_api,
                    current?.mcpServers?.atlassian,
                ].find(
                    (server) =>
                        server?.headers?.Authorization && !server.mcpClientId,
                );
                // Older exchanges also copied MCP-only tokens into this alias.
                if (legacy) {
                    grant = legacy;
                    await save(grant);
                }
            }
            return use(grant?.headers ? grant : null, save);
        },
    );
}

// Older MCP initiation routes used a REST grant for their MCP connection.
export async function installLegacyAtlassianMcp(user, grant) {
    if (user.mcpServers?.atlassian?.mcpClientId) return false;
    user.mcpServers = { ...user.mcpServers, atlassian: grant };
    await user.save();
    return true;
}
