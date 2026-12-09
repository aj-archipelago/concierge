import {
    CONNECTOR_PROVIDERS,
    connectorProvider,
} from "../../../src/utils/connectorProviders.js";
import {
    readConnectorAdministration,
    writeConnectorAdministration,
} from "./connector-admin-store.mjs";
import { connectorError } from "./connector-store.mjs";
import { validateMcpServerUrl } from "./mcpUrlValidation.js";

export function resolveConnectorProvider(id, administration) {
    const definition = connectorProvider(id);
    if (!definition) throw connectorError("connector_invalid_settings");
    const saved = administration.providers?.[id] || {};
    const values = {};
    const sources = {};
    for (const field of definition.fields) {
        const inherited =
            field.type === "boolean"
                ? process.env[field.env] === "true"
                : process.env[field.env] || "";
        const own = Object.hasOwn(saved.values || {}, field.key);
        values[field.key] = own ? saved.values[field.key] : inherited;
        sources[field.key] = own
            ? "admin"
            : values[field.key]
              ? "deployment"
              : "missing";
    }
    const missing = definition.fields
        .filter((f) => f.required && !values[f.key])
        .map((f) => f.key);
    const enabled = saved.enabled !== false;
    return {
        id,
        enabled,
        ready: !missing.length,
        available: enabled && !missing.length,
        status: !enabled ? "disabled" : missing.length ? "setup" : "ready",
        values,
        sources,
        missing,
        ...(id === "custom"
            ? {
                  registrations:
                      saved.registrations ??
                      JSON.parse(process.env.MCP_OAUTH_CLIENTS || "{}"),
              }
            : {}),
    };
}
export async function getConnectorConfiguration(id) {
    return resolveConnectorProvider(id, await readConnectorAdministration());
}
export async function requireConnectorEnabled(id) {
    const config = await getConnectorConfiguration(id);
    if (!config.enabled)
        throw connectorError("connector_provider_disabled", 403);
    return config;
}
export async function requireConnectorAvailable(id) {
    const config = await requireConnectorEnabled(id);
    if (!config.ready) throw connectorError("connector_setup_required", 503);
    return config;
}
export function connectorForMcpServer(key, config) {
    if (config?.type === "local-companion") return "companion";
    if (key === "atlassian_api") return "atlassian";
    if (["atlassian", "slack", "github"].includes(key)) return key;
    // A renamed custom server cannot bypass a provider's disable switch.
    try {
        const host = new URL(config?.url).hostname;
        if (host === "mcp.slack.com") return "slack";
        if (host === "api.githubcopilot.com") return "github";
        if (host === "atlassian.com" || host.endsWith(".atlassian.com"))
            return "atlassian";
    } catch {
        /* Invalid URLs remain subject to the normal MCP validation. */
    }
    return "custom";
}
export function mcpServerEnabled(key, server, administration) {
    const id = connectorForMcpServer(key, server);
    return (
        resolveConnectorProvider(id, administration).enabled &&
        resolveConnectorProvider(
            connectorForMcpServer("__url__", server),
            administration,
        ).enabled &&
        (!key.startsWith("custom-") ||
            resolveConnectorProvider("custom", administration).enabled)
    );
}
function publicProvider(config, admin) {
    const result = {
        id: config.id,
        enabled: config.enabled,
        ready: config.ready,
        available: config.available,
        status: config.status,
    };
    if (!admin) return result;
    const fields = connectorProvider(config.id).fields;
    result.values = Object.fromEntries(
        fields
            .filter((f) => !f.secret)
            .map((f) => [f.key, config.values[f.key]]),
    );
    result.secrets = Object.fromEntries(
        fields
            .filter((f) => f.secret)
            .map((f) => [f.key, Boolean(config.values[f.key])]),
    );
    result.sources = config.sources;
    result.missing = config.missing;
    if (config.registrations)
        result.registrations = Object.entries(config.registrations).map(
            ([url, registration]) => ({
                url,
                clientId: registration.clientId,
                issuer: registration.issuer,
                authorizationEndpoint: registration.authorizationEndpoint,
                tokenEndpoint: registration.tokenEndpoint,
                scopes: registration.scopes || [],
                hasSecret: Boolean(registration.clientSecret),
            }),
        );
    return result;
}
export async function connectorCatalog({ admin = false } = {}) {
    const administration = await readConnectorAdministration();
    return {
        providers: CONNECTOR_PROVIDERS.map(({ id }) =>
            publicProvider(resolveConnectorProvider(id, administration), admin),
        ),
        ...(admin
            ? {
                  applicationUrl: process.env.NEXT_PUBLIC_APP_URL || null,
                  revision: administration.revision,
                  updatedAt: administration.updatedAt,
                  canSave:
                      Buffer.from(
                          process.env.MONGO_ENCRYPTION_KEY || "",
                          "base64",
                      ).length === 96,
              }
            : {}),
    };
}
function validUrl(value, originOnly = false) {
    const checked = validateMcpServerUrl(value);
    if (!checked.ok) throw connectorError("connector_invalid_url");
    const url = new URL(checked.url);
    if (
        url.protocol !== "https:" ||
        (originOnly && (url.pathname !== "/" || url.search || url.hash))
    )
        throw connectorError("connector_invalid_url");
    return value;
}
function validateValue(field, value) {
    if (value === null) return field.type === "boolean" ? false : "";
    if (field.type === "boolean") {
        if (typeof value !== "boolean")
            throw connectorError("connector_invalid_settings");
        return value;
    }
    if (typeof value !== "string" || value.length > 8192)
        throw connectorError("connector_invalid_settings");
    value = value.trim();
    if (value && field.type === "url")
        validUrl(value, field.key === "relayUrl");
    if (value && field.key === "projectNumber" && !/^\d+$/.test(value))
        throw connectorError("connector_invalid_project");
    if (
        value &&
        field.key === "namespace" &&
        !/^[a-zA-Z0-9_.-]{1,120}$/.test(value)
    )
        throw connectorError("connector_invalid_namespace");
    if (field.key === "allowedDomains") {
        const domains = value
            .toLowerCase()
            .split(",")
            .map((d) => d.trim())
            .filter(Boolean);
        if (
            domains.some(
                (d) =>
                    d.length > 253 ||
                    !d.includes(".") ||
                    d
                        .split(".")
                        .some(
                            (part) =>
                                !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
                                    part,
                                ),
                        ),
            )
        )
            throw connectorError("connector_invalid_domains");
        value = [...new Set(domains)].join(",");
    }
    return value;
}
function registrationsFromInput(entries, previous) {
    if (!Array.isArray(entries) || entries.length > 50)
        throw connectorError("connector_invalid_settings");
    const result = {};
    for (const entry of entries) {
        const url = validUrl(entry.url);
        if (Object.hasOwn(result, url))
            throw connectorError("connector_invalid_settings");
        const next = {};
        for (const key of ["issuer", "authorizationEndpoint", "tokenEndpoint"])
            next[key] = validUrl(entry[key]);
        if (
            typeof entry.clientId !== "string" ||
            !entry.clientId.trim() ||
            entry.clientId.length > 2048
        )
            throw connectorError("connector_invalid_settings");
        next.clientId = entry.clientId.trim();
        if (
            !Array.isArray(entry.scopes) ||
            entry.scopes.length > 100 ||
            entry.scopes.some(
                (s) =>
                    typeof s !== "string" ||
                    !s ||
                    /\s/.test(s) ||
                    s.length > 500,
            )
        )
            throw connectorError("connector_invalid_settings");
        next.scopes = entry.scopes;
        const supplied = entry.clientSecret;
        if (
            supplied !== undefined &&
            supplied !== null &&
            (typeof supplied !== "string" || supplied.length > 8192)
        )
            throw connectorError("connector_invalid_settings");
        next.clientSecret =
            supplied === null
                ? ""
                : supplied?.trim() || previous[url]?.clientSecret || "";
        result[url] = next;
    }
    return result;
}
export async function saveConnectorSettings(admin, body) {
    const definition = connectorProvider(body.provider);
    if (
        !definition ||
        !Number.isSafeInteger(body.revision) ||
        typeof body.enabled !== "boolean" ||
        !body.values ||
        typeof body.values !== "object" ||
        Array.isArray(body.values)
    )
        throw connectorError("connector_invalid_settings");
    await writeConnectorAdministration(body.revision, admin, (current) => {
        const previous = current.providers[body.provider] || {};
        const values = { ...previous.values };
        for (const [key, value] of Object.entries(body.values)) {
            const field = definition.fields.find((f) => f.key === key);
            if (!field) throw connectorError("connector_invalid_settings");
            // Empty password inputs retain stored/deployment secrets. Null clears.
            if (field.secret && value === "") continue;
            values[key] = validateValue(field, value);
        }
        if (body.inherit !== undefined) {
            if (
                !Array.isArray(body.inherit) ||
                body.inherit.some(
                    (key) => !definition.fields.some((f) => f.key === key),
                )
            )
                throw connectorError("connector_invalid_settings");
            for (const key of body.inherit) delete values[key];
        }
        const next = { ...previous, enabled: body.enabled, values };
        if (body.registrations !== undefined) {
            if (body.provider !== "custom")
                throw connectorError("connector_invalid_settings");
            next.registrations = registrationsFromInput(
                body.registrations,
                resolveConnectorProvider("custom", current).registrations,
            );
        }
        return {
            ...current,
            providers: { ...current.providers, [body.provider]: next },
        };
    });
    return connectorCatalog({ admin: true });
}
