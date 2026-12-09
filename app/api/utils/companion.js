import { getConnectorConfiguration } from "./connector-configuration.mjs";
import Connection from "../models/connector-connection.mjs";
import { connectionId } from "./connector-store.mjs";

export const DEFAULT_COMPANION_POLICY = Object.freeze({
    allowOwnAssistants: true,
    allowOtherAssistants: false,
    approvedAssistants: {},
});

export function normalizeCompanionPolicy(settings = {}) {
    const rawMap =
        settings?.approvedAssistants &&
        typeof settings.approvedAssistants === "object" &&
        !Array.isArray(settings.approvedAssistants)
            ? settings.approvedAssistants
            : {};
    const approvedAssistants = {};
    for (const [id, value] of Object.entries(rawMap)) {
        if (
            typeof id === "string" &&
            id.length > 0 &&
            id.length <= 256 &&
            (value === "allow" || value === "deny")
        ) {
            approvedAssistants[id] = value;
        }
    }
    return {
        allowOwnAssistants: settings?.allowOwnAssistants !== false,
        allowOtherAssistants: settings?.allowOtherAssistants === true,
        approvedAssistants,
    };
}

export function isOwnAssistant(entity, user) {
    if (!entity) return true;
    if (entity.kind === "personal" || entity.isOwner === true) return true;
    if (user?.personalEntityId && entity.id === user.personalEntityId)
        return true;
    return false;
}

export function companionAssistantAllowed(policy, entity, user) {
    if (!entity) return true;
    const normalized = normalizeCompanionPolicy(policy);
    if (entity.id && normalized.approvedAssistants[entity.id] === "allow")
        return true;
    if (entity.id && normalized.approvedAssistants[entity.id] === "deny")
        return false;
    return isOwnAssistant(entity, user)
        ? normalized.allowOwnAssistants
        : normalized.allowOtherAssistants;
}

export async function readCompanionPolicy(user) {
    if (!user?._id || ["anonymous", "nodb"].includes(user.userId)) {
        return normalizeCompanionPolicy();
    }
    const doc = await Connection.findById(connectionId(user._id, "companion"));
    return normalizeCompanionPolicy(doc?.settings);
}

async function localAccessAllowed(user, entity, policy) {
    try {
        return companionAssistantAllowed(
            policy || (await readCompanionPolicy(user)),
            entity,
            user,
        );
    } catch {
        console.warn("[Companion] Assistant access policy is unavailable");
        return false;
    }
}

export async function publicCompanionConfiguration() {
    const config = await getConnectorConfiguration("companion");
    const downloads = {};
    for (const [platform, key] of Object.entries({
        mac: "downloadMac",
        windows: "downloadWindows",
    })) {
        try {
            const url = new URL(config.values[key]);
            if (url.protocol === "https:" && !url.username && !url.password)
                downloads[platform] = `/api/companion/download/${platform}`;
        } catch {
            /* A missing or invalid installer must not break discovery. */
        }
    }
    return {
        status: config.status,
        enabled: config.available,
        canDisconnect: config.ready,
        relayUrl: config.available ? config.values.relayUrl : undefined,
        downloads,
        internalPreview: Boolean(config.values.internalPreview),
        setupUrl: "/companion",
    };
}

export async function companionSettings({ allowDisabled = false } = {}) {
    const config = await getConnectorConfiguration("companion");
    if (!allowDisabled && !config.enabled) return null;
    const relayUrl = config.values.relayUrl;
    const key = config.values.adminKey;
    const namespace = config.values.namespace;
    if (!relayUrl || !key || !namespace) return null;
    const url = new URL(relayUrl);
    if (
        url.protocol !== "https:" &&
        !(
            process.env.NODE_ENV !== "production" &&
            url.protocol === "http:" &&
            ["127.0.0.1", "localhost"].includes(url.hostname)
        )
    ) {
        throw new Error("Companion relay must use HTTPS");
    }
    if (
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
    )
        throw new Error("Invalid companion relay origin");
    return { relayUrl: url.origin, key, namespace };
}

export async function companionAdmin(user, action, data = {}) {
    const settings = await companionSettings({
        allowDisabled: action === "revoke" || action === "devices",
    });
    if (!settings) throw new Error("Companion connections are not enabled");
    if (!user?._id || user.userId === "nodb")
        throw new Error("Sign in to connect a computer");
    if (
        ![
            "devices",
            "pair",
            "revoke",
            "config",
            "handoff",
            "handoff-status",
        ].includes(action)
    )
        throw new Error("Invalid companion action");
    const response = await fetch(`${settings.relayUrl}/v1/admin/${action}`, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${settings.key}`,
        },
        body: JSON.stringify({
            ...data,
            owner: `${settings.namespace}:${user._id}`,
        }),
    });
    const result = await response.json();
    if (!response.ok)
        throw Object.assign(
            new Error("Could not update the computer connection"),
            { status: response.status },
        );
    return result;
}

export async function createCompanionHandoff(user, request, intent) {
    requireCompanionOrigin(request);
    const site = new URL(process.env.CONCIERGE_PUBLIC_URL || request.url)
        .origin;
    const result = await companionAdmin(user, "handoff", {
        site,
        account: user?.username || user?.name || "",
        intent,
    });
    const deepLink = new URL("concierge-companion://connect");
    deepLink.searchParams.set("site", site);
    deepLink.searchParams.set("ticket", result.ticket);
    return { deepLink: deepLink.href, expiresIn: result.expiresIn };
}

export async function localMcpConfigForUser(
    user,
    { headless = false, entity = null, policy = null } = {},
) {
    if (headless || !(await companionSettings()) || !user?._id) return {};
    if (entity && !(await localAccessAllowed(user, entity, policy))) return {};
    try {
        return (await companionAdmin(user, "config")).config || {};
    } catch {
        console.warn(
            "[Companion] Local tools are unavailable for this request",
        );
        return {};
    }
}

export async function filterLocalCompanionMcpConfig(
    mcpConfig,
    user,
    entity,
    { policy = null } = {},
) {
    if (!mcpConfig) return mcpConfig;
    let parsed;
    try {
        parsed = JSON.parse(mcpConfig);
    } catch {
        return mcpConfig;
    }
    if (!parsed || typeof parsed !== "object") return mcpConfig;
    const hasLocal = Object.values(parsed).some(
        (srv) => srv?.type === "local-companion",
    );
    if (!hasLocal) return mcpConfig;
    const assistant = entity || {
        kind: "personal",
        id: user?.personalEntityId,
    };
    if (await localAccessAllowed(user, assistant, policy)) {
        return mcpConfig;
    }
    const filtered = {};
    for (const [key, srv] of Object.entries(parsed)) {
        if (srv?.type !== "local-companion") filtered[key] = srv;
    }
    return Object.keys(filtered).length > 0 ? JSON.stringify(filtered) : null;
}

export function requireCompanionOrigin(request) {
    const expected = new URL(process.env.CONCIERGE_PUBLIC_URL || request.url)
        .origin;
    if (request.headers.get("origin") !== expected)
        throw Object.assign(new Error("Same-origin request required"), {
            status: 403,
        });
}
