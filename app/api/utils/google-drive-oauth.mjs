import {
    getConnectorConfiguration,
    requireConnectorAvailable,
} from "./connector-configuration.mjs";
import { randomBytes, createHash } from "node:crypto";
import {
    connectorError,
    saveConnection,
    withConnectorConnection,
} from "./connector-store.mjs";

export const GOOGLE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE_SEARCH_SCOPE =
    "https://www.googleapis.com/auth/drive.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const cleanScopes = (value) =>
    String(value || "")
        .split(/\s+/)
        .filter(Boolean);

export async function googleDriveConfiguration() {
    const config = await getConnectorConfiguration("google");
    return {
        enabled: config.available,
        status: config.status,
        searchEnabled: config.enabled && config.values.searchEnabled,
        pickerEnabled:
            config.available &&
            Boolean(config.values.pickerApiKey && config.values.projectNumber),
        reviewPreviewEnabled:
            config.enabled && config.values.reviewPreviewEnabled,
    };
}

export async function publicGoogleConnection(connection) {
    const credentials = connection?.credentials || {};
    const settings = connection?.settings || {};
    return {
        ...(await googleDriveConfiguration()),
        connected: Boolean(credentials.accessToken),
        needsReconnect: Boolean(credentials.needsReconnect),
        account: credentials.account
            ? {
                  email: credentials.account.email,
                  name: credentials.account.name,
              }
            : null,
        mode: settings.mode || "selected",
        defaultAccess: settings.defaultAccess || "edit",
        assistants: settings.assistants || {},
        selectedFiles: settings.selectedFiles || [],
        expiresAt: credentials.expiresAt,
    };
}

async function tokenRequest(parameters) {
    const config = await requireConnectorAvailable("google");
    if (!config.available) throw connectorError("google_not_configured", 503);
    let response;
    try {
        response = await fetch(TOKEN_URL, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(15000),
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                ...parameters,
                client_id: config.values.clientId,
                client_secret: config.values.clientSecret,
            }).toString(),
        });
    } catch {
        throw connectorError("google_temporarily_unavailable", 503);
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.access_token) {
        throw connectorError(
            result.error === "invalid_grant"
                ? "google_reconnect_required"
                : "google_authorization_failed",
            response.status >= 500 ? 503 : 401,
        );
    }
    return result;
}

export async function beginGoogleAuthorization(
    user,
    redirectUri,
    mode = "selected",
) {
    const config = await requireConnectorAvailable("google");
    const configuration = await googleDriveConfiguration();
    if (!configuration.enabled)
        throw connectorError("google_not_configured", 503);
    if (!["selected", "search"].includes(mode))
        throw connectorError("google_invalid_mode");
    if (mode === "search" && !configuration.searchEnabled)
        throw connectorError("google_search_disabled", 403);
    return withConnectorConnection(user, "google", async (connection) => {
        const verifier = randomBytes(32).toString("base64url");
        const state = randomBytes(32).toString("base64url");
        connection.credentials = {
            ...connection.credentials,
            pending: {
                verifier,
                state,
                redirectUri,
                mode,
                expiresAt: Date.now() + 10 * 60 * 1000,
            },
        };
        await saveConnection(connection);
        const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        url.search = new URLSearchParams({
            client_id: config.values.clientId,
            redirect_uri: redirectUri,
            response_type: "code",
            state,
            code_challenge: createHash("sha256")
                .update(verifier)
                .digest("base64url"),
            code_challenge_method: "S256",
            access_type: "offline",
            prompt: "consent select_account",
            scope: [
                "openid",
                "email",
                "profile",
                GOOGLE_FILE_SCOPE,
                ...(mode === "search" ? [GOOGLE_SEARCH_SCOPE] : []),
            ].join(" "),
        }).toString();
        return { authorizeUrl: url.toString() };
    });
}

export async function completeGoogleAuthorization(user, { code, state }) {
    if (
        typeof code !== "string" ||
        code.length > 4096 ||
        typeof state !== "string"
    )
        throw connectorError("google_invalid_callback");
    return withConnectorConnection(user, "google", async (connection) => {
        const pending = connection.credentials?.pending;
        if (
            !pending ||
            pending.state !== state ||
            pending.expiresAt <= Date.now()
        )
            throw connectorError("google_invalid_callback");
        // Consume once before the network exchange. A lost callback can be
        // restarted; a replay must never exchange the same authorization code.
        connection.credentials = { ...connection.credentials };
        delete connection.credentials.pending;
        await saveConnection(connection);
        const tokens = await tokenRequest({
            grant_type: "authorization_code",
            code,
            code_verifier: pending.verifier,
            redirect_uri: pending.redirectUri,
        });
        const response = await fetch(
            "https://openidconnect.googleapis.com/v1/userinfo",
            {
                headers: { Authorization: `Bearer ${tokens.access_token}` },
                redirect: "error",
                signal: AbortSignal.timeout(15000),
                cache: "no-store",
            },
        );
        const account = await response.json().catch(() => ({}));
        if (
            !response.ok ||
            !account.sub ||
            !account.email ||
            !account.email_verified
        )
            throw connectorError("google_account_unverified", 403);
        const allowedDomains = (
            (await getConnectorConfiguration("google")).values.allowedDomains ||
            ""
        )
            .toLowerCase()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        if (
            allowedDomains.length &&
            !allowedDomains.includes(account.email.split("@")[1].toLowerCase())
        )
            throw connectorError("google_account_not_allowed", 403);
        const scopes = cleanScopes(tokens.scope);
        if (
            !scopes.includes(GOOGLE_FILE_SCOPE) ||
            (pending.mode === "search" && !scopes.includes(GOOGLE_SEARCH_SCOPE))
        )
            throw connectorError("google_permissions_missing", 403);
        const sameAccount =
            connection.credentials?.account?.sub === account.sub;
        const refreshToken =
            tokens.refresh_token ||
            (sameAccount ? connection.credentials.refreshToken : null);
        if (!refreshToken)
            throw connectorError("google_reconnect_required", 401);
        connection.credentials = {
            accessToken: tokens.access_token,
            refreshToken,
            scopes,
            account: {
                sub: account.sub,
                email: account.email,
                name: account.name,
            },
            expiresAt: Date.now() + Number(tokens.expires_in || 3600) * 1000,
        };
        connection.settings = {
            defaultAccess: "edit",
            ...connection.settings,
            mode: pending.mode,
            selectedFiles: sameAccount
                ? connection.settings?.selectedFiles || []
                : [],
        };
        await saveConnection(connection);
        return publicGoogleConnection(connection);
    });
}

export async function googleAccessToken(connection) {
    const config = await requireConnectorAvailable("google");
    const domains = config.values.allowedDomains
        .split(",")
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
    if (
        domains.length &&
        !domains.includes(
            connection.credentials?.account?.email
                ?.split("@")[1]
                ?.toLowerCase(),
        )
    )
        throw connectorError("google_account_not_allowed", 403);
    const credentials = connection.credentials || {};
    if (!credentials.accessToken || credentials.needsReconnect)
        throw connectorError("google_reconnect_required", 401);
    if (credentials.expiresAt > Date.now() + 60000)
        return credentials.accessToken;
    if (!credentials.refreshToken)
        throw connectorError("google_reconnect_required", 401);
    try {
        const tokens = await tokenRequest({
            grant_type: "refresh_token",
            refresh_token: credentials.refreshToken,
        });
        connection.credentials = {
            ...credentials,
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token || credentials.refreshToken,
            expiresAt: Date.now() + Number(tokens.expires_in || 3600) * 1000,
            scopes: tokens.scope
                ? cleanScopes(tokens.scope)
                : credentials.scopes,
        };
        await saveConnection(connection);
        return tokens.access_token;
    } catch (error) {
        if (error.code === "google_reconnect_required") {
            connection.credentials = { ...credentials, needsReconnect: true };
            await saveConnection(connection);
        }
        throw error;
    }
}

export async function markGoogleReconnect(connection) {
    connection.credentials = {
        ...connection.credentials,
        needsReconnect: true,
    };
    await saveConnection(connection);
}

export async function disconnectGoogle(user) {
    return withConnectorConnection(user, "google", async (connection) => {
        const token =
            connection.credentials?.refreshToken ||
            connection.credentials?.accessToken;
        connection.credentials = {};
        connection.settings = { ...connection.settings, selectedFiles: [] };
        await saveConnection(connection);
        if (!token) return { disconnected: true, revoked: true };
        try {
            const response = await fetch(
                "https://oauth2.googleapis.com/revoke",
                {
                    method: "POST",
                    redirect: "error",
                    signal: AbortSignal.timeout(15000),
                    headers: {
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body: new URLSearchParams({ token }).toString(),
                },
            );
            return { disconnected: true, revoked: response.ok };
        } catch {
            return { disconnected: true, revoked: false };
        }
    });
}
