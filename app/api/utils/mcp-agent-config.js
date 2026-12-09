import { readConnectorAdministration } from "./connector-admin-store.mjs";
import {
    mcpServerEnabled,
    resolveConnectorProvider,
} from "./connector-configuration.mjs";
import {
    FEATURED_PRESET_IDS,
    MCP_PRESETS,
} from "../../../src/utils/mcpPresets.js";
import { refreshExpiringMcpServersForUser } from "./mcp-token-refresh.js";
import { localMcpConfigForUser } from "./companion.js";

async function resolveAtlassianCloudId({ user, mcpServers, logPrefix }) {
    const atlassian = mcpServers?.atlassian;
    if (!atlassian) return;

    if (
        !atlassian.mcpClientId &&
        atlassian.headers?.Authorization &&
        !atlassian.cloudId
    ) {
        try {
            const resourcesRes = await fetch(
                "https://api.atlassian.com/oauth/token/accessible-resources",
                {
                    headers: {
                        Authorization: atlassian.headers.Authorization,
                    },
                },
            );
            if (resourcesRes.ok) {
                const resources = await resourcesRes.json();
                if (resources.length > 0) {
                    const cloudId = resources[0].id;
                    console.log(
                        `${logPrefix} Auto-resolved Atlassian cloud ID: ${cloudId} (${resources[0].name})`,
                    );
                    atlassian.cloudId = cloudId;
                    atlassian.headers ??= {};
                    atlassian.headers["X-Atlassian-Cloud-Id"] = cloudId;

                    if (user?.mcpServers) {
                        user.mcpServers.atlassian = atlassian;
                        user.markModified?.("mcpServers");
                        await user.save?.();
                    }
                }
            }
        } catch (err) {
            console.warn(
                `${logPrefix} Failed to auto-resolve Atlassian cloud ID:`,
                err.message,
            );
        }
    }

    if (atlassian?.cloudId && !atlassian.headers?.["X-Atlassian-Cloud-Id"]) {
        atlassian.headers ??= {};
        atlassian.headers["X-Atlassian-Cloud-Id"] = atlassian.cloudId;
    }
}

export async function buildMcpAgentConfigForUser(
    user,
    {
        logPrefix = "[MCP:agent]",
        headless = false,
        includeAvailableServers = !headless,
        entity = null,
        allowedServerKeys = null,
    } = {},
) {
    const administration = await readConnectorAdministration();
    const enabled = (key, server) =>
        (!allowedServerKeys || allowedServerKeys.includes(key)) &&
        mcpServerEnabled(key, server, administration);
    const refreshResult = await refreshExpiringMcpServersForUser(user, {
        logPrefix,
        allowServer: enabled,
    });
    const unavailableServerKeys = new Set(
        refreshResult.unavailableServers.map((server) => server.serverKey),
    );
    const mcpServers =
        refreshResult.mcpServers && typeof refreshResult.mcpServers === "object"
            ? { ...refreshResult.mcpServers }
            : {};

    for (const [key, server] of Object.entries(mcpServers)) {
        if (!enabled(key, server)) delete mcpServers[key];
    }

    // atlassian_api is a service-token alias, not a Cortex MCP server.
    if (mcpServers?.atlassian_api) {
        delete mcpServers.atlassian_api;
    }
    if (headless) {
        for (const serverKey of unavailableServerKeys) {
            delete mcpServers[serverKey];
        }
    }

    // Companion grants come only from the authenticated relay, never from a
    // customer-editable remote connector record. Keep unattended jobs excluded.
    for (const [key, server] of Object.entries(mcpServers)) {
        if (server?.type === "local-companion") delete mcpServers[key];
    }
    Object.assign(
        mcpServers,
        allowedServerKeys
            ? {}
            : await localMcpConfigForUser(user, { headless, entity }),
    );

    const mcpServerKeys = mcpServers ? Object.keys(mcpServers) : [];
    console.log(
        `${logPrefix} userId=${user?.userId || user?._id || "unknown"} | mcpServers keys=[${mcpServerKeys.join(",")}] | hasServers=${mcpServerKeys.length > 0}`,
    );

    if (mcpServerKeys.length > 0) {
        for (const key of mcpServerKeys) {
            const srv = mcpServers[key];
            console.log(
                `${logPrefix}   ${key}: url=${srv?.url} | hasAuth=${!!srv?.headers?.Authorization} | hasCloudId=${!!srv?.headers?.["X-Atlassian-Cloud-Id"]} | expiresAt=${srv?.expiresAt ? new Date(srv.expiresAt).toISOString() : "none"} | hasRefreshToken=${!!srv?.refreshToken}`,
            );
        }
        await resolveAtlassianCloudId({ user, mcpServers, logPrefix });
    }

    // Only transport credentials leave Concierge for a published invocation.
    if (allowedServerKeys) {
        for (const key of Object.keys(mcpServers)) {
            const { url, type, headers } = mcpServers[key];
            mcpServers[key] = { url, type, headers };
        }
    }
    const mcpConfig =
        mcpServers && Object.keys(mcpServers).length > 0
            ? JSON.stringify(mcpServers)
            : null;
    const atlassianCloudId = mcpServers?.atlassian?.cloudId;
    const atlassianHeader =
        mcpServers?.atlassian?.headers?.["X-Atlassian-Cloud-Id"];
    console.log(
        `${logPrefix} mcpConfig=${mcpConfig ? "set (" + mcpConfig.length + " chars)" : "null"} | atlassian.cloudId=${atlassianCloudId || "MISSING"} | atlassian.header.X-Atlassian-Cloud-Id=${atlassianHeader || "MISSING"}`,
    );

    const connectedKeys = new Set(mcpServerKeys);
    const availableServers = includeAvailableServers
        ? FEATURED_PRESET_IDS.filter(
              (id) =>
                  !connectedKeys.has(id) &&
                  resolveConnectorProvider(id, administration).available,
          ).map((id) => {
              const preset = MCP_PRESETS[id];
              return {
                  id: preset.id,
                  name: preset.name,
                  description: preset.description,
                  connectUrl: "/connectors",
              };
          })
        : [];

    return {
        mcpConfig,
        mcpAvailableServers:
            availableServers.length > 0
                ? JSON.stringify(availableServers)
                : null,
        refreshedMcpServers: refreshResult.refreshedServers,
        unavailableMcpServers: refreshResult.unavailableServers,
    };
}
