/** @jest-environment node */
import Connection from "../../models/connector-connection.mjs";
import { getRedisConnection } from "../redis.mjs";
import {
    connectionId,
    saveConnection,
    withConnectorConnection,
} from "../connector-store.mjs";
import {
    beginGoogleAuthorization,
    completeGoogleAuthorization,
    disconnectGoogle,
    GOOGLE_FILE_SCOPE,
    GOOGLE_SEARCH_SCOPE,
    googleAccessToken,
    publicGoogleConnection,
} from "../google-drive-oauth.mjs";

jest.mock("../../models/connector-connection.mjs", () => ({
    __esModule: true,
    default: Object.assign(jest.fn(), { findById: jest.fn() }),
}));
jest.mock("../redis.mjs", () => ({ getRedisConnection: jest.fn() }));

const originalFetch = global.fetch;
const originalEnv = { ...process.env };
const user = { _id: "user-1", userId: "member-1", contextId: "context-1" };
let documents;
beforeEach(() => {
    jest.clearAllMocks();
    process.env.GOOGLE_PICKER_API_KEY = "picker";
    process.env.GOOGLE_CLOUD_PROJECT_NUMBER = "1234";
    process.env.GOOGLE_WORKSPACE_CLIENT_ID = "client";
    process.env.GOOGLE_WORKSPACE_CLIENT_SECRET = "client-secret";
    process.env.GOOGLE_DRIVE_SEARCH_ENABLED = "false";
    delete process.env.GOOGLE_WORKSPACE_ALLOWED_DOMAINS;
    documents = new Map();
    Connection.mockImplementation((value) => {
        const document = {
            ...value,
            credentials: {},
            settings: {},
            markModified: jest.fn(),
            save: jest.fn(async () => documents.set(value._id, document)),
        };
        return document;
    });
    Connection.findById.mockImplementation(async (id) => documents.get(id));
    const locks = new Map();
    getRedisConnection.mockReturnValue({
        set: jest.fn(async (key, value) => {
            if (locks.has(key)) return null;
            locks.set(key, value);
            return "OK";
        }),
        eval: jest.fn(async (_script, _count, key, lease) => {
            if (locks.get(key) === lease) locks.delete(key);
        }),
    });
    global.fetch = jest.fn(
        async (url) =>
            new Response(
                JSON.stringify(
                    url.includes("userinfo")
                        ? {
                              sub: "google-user",
                              email: "editor@example.com",
                              email_verified: true,
                              name: "Editor",
                          }
                        : {
                              access_token: "access-secret",
                              refresh_token: "refresh-secret",
                              expires_in: 3600,
                              scope: `openid email profile ${GOOGLE_FILE_SCOPE}`,
                          },
                ),
                { headers: { "Content-Type": "application/json" } },
            ),
    );
});
afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
});
const authorize = async () => {
    const start = await beginGoogleAuthorization(
        user,
        "https://concierge.example/code/google-drive",
        "selected",
    );
    return new URL(start.authorizeUrl).searchParams.get("state");
};

it("uses PKCE, offline access and selected-file scopes, with a one-use user-bound callback", async () => {
    const state = await authorize();
    const record = documents.get(connectionId(user._id, "google"));
    expect(record.credentials.pending.verifier.length).toBeGreaterThan(40);
    await expect(
        completeGoogleAuthorization(
            { ...user, _id: "other-user" },
            { code: "code", state },
        ),
    ).rejects.toThrow("google_invalid_callback");
    expect(global.fetch).not.toHaveBeenCalled();
    const result = await completeGoogleAuthorization(user, {
        code: "code",
        state,
    });
    expect(result).toMatchObject({
        connected: true,
        account: { email: "editor@example.com" },
        mode: "selected",
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("verifier");
    await expect(
        completeGoogleAuthorization(user, { code: "code", state }),
    ).rejects.toThrow("google_invalid_callback");
    expect(global.fetch).toHaveBeenCalledTimes(2);
    const sent = new URLSearchParams(global.fetch.mock.calls[0][1].body);
    expect(sent.get("code_verifier")).toBeTruthy();
    expect(sent.get("client_secret")).toBe("client-secret");
    expect(global.fetch.mock.calls[0][1].redirect).toBe("error");
});

it("requires admin enablement and the actual granted scope for broad Drive search", async () => {
    await expect(
        beginGoogleAuthorization(
            user,
            "https://concierge.example/code/google-drive",
            "search",
        ),
    ).rejects.toThrow("google_search_disabled");
    process.env.GOOGLE_DRIVE_SEARCH_ENABLED = "true";
    const { authorizeUrl } = await beginGoogleAuthorization(
        user,
        "https://concierge.example/code/google-drive",
        "search",
    );
    const params = new URL(authorizeUrl).searchParams;
    expect(params.get("scope")).toContain(GOOGLE_SEARCH_SCOPE);
    expect(params.get("access_type")).toBe("offline");
    await expect(
        completeGoogleAuthorization(user, {
            code: "code",
            state: params.get("state"),
        }),
    ).rejects.toThrow("google_permissions_missing");
    expect(
        (
            await publicGoogleConnection(
                documents.get(connectionId(user._id, "google")),
            )
        ).connected,
    ).toBe(false);
});

it("does not carry selected resources or another account's refresh token into a different Google identity", async () => {
    await withConnectorConnection(user, "google", async (connection) => {
        connection.credentials = {
            account: { sub: "previous" },
            accessToken: "old-access",
            refreshToken: "old-refresh",
        };
        connection.settings = { selectedFiles: [{ id: "private-old-file" }] };
        await saveConnection(connection);
    });
    const state = await authorize();
    const result = await completeGoogleAuthorization(user, {
        code: "code",
        state,
    });
    expect(result.selectedFiles).toEqual([]);
    expect(
        documents.get(connectionId(user._id, "google")).credentials
            .refreshToken,
    ).toBe("refresh-secret");
});

it("serializes refresh across concurrent requests and retains refresh tokens omitted from renewal", async () => {
    await withConnectorConnection(user, "google", async (connection) => {
        connection.credentials = {
            accessToken: "expired",
            refreshToken: "stable-refresh",
            expiresAt: 0,
        };
        await saveConnection(connection);
    });
    global.fetch.mockResolvedValue(
        new Response(
            JSON.stringify({ access_token: "renewed", expires_in: 3600 }),
        ),
    );
    const results = await Promise.all(
        [1, 2].map(() =>
            withConnectorConnection(user, "google", googleAccessToken),
        ),
    );
    expect(results).toEqual(["renewed", "renewed"]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(
        documents.get(connectionId(user._id, "google")).credentials
            .refreshToken,
    ).toBe("stable-refresh");
});

it("cannot resurrect credentials when disconnect races a token renewal", async () => {
    await withConnectorConnection(user, "google", async (connection) => {
        connection.credentials = {
            accessToken: "expired",
            refreshToken: "stable-refresh",
            expiresAt: 0,
        };
        await saveConnection(connection);
    });
    let release;
    const waiting = new Promise((resolve) => {
        release = resolve;
    });
    global.fetch.mockImplementation(async (url) => {
        if (url.includes("/token")) {
            await waiting;
            return new Response(
                JSON.stringify({ access_token: "renewed", expires_in: 3600 }),
            );
        }
        return new Response("", { status: 200 });
    });
    const renewal = withConnectorConnection(user, "google", googleAccessToken);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const disconnect = disconnectGoogle(user);
    release();
    await Promise.all([renewal, disconnect]);
    const connection = documents.get(connectionId(user._id, "google"));
    expect(connection.credentials).toEqual({});
    await expect(googleAccessToken(connection)).rejects.toThrow(
        "google_reconnect_required",
    );
});

it("marks revoked grants for reconnection but preserves credentials during transient outages", async () => {
    const connection = new Connection({ _id: "c" });
    connection.credentials = {
        accessToken: "expired",
        refreshToken: "refresh",
        expiresAt: 0,
    };
    global.fetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "temporarily_unavailable" }), {
            status: 503,
        }),
    );
    await expect(googleAccessToken(connection)).rejects.toThrow(
        "google_authorization_failed",
    );
    expect(connection.credentials.needsReconnect).toBeUndefined();
    global.fetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "invalid_grant" }), {
            status: 400,
        }),
    );
    await expect(googleAccessToken(connection)).rejects.toThrow(
        "google_reconnect_required",
    );
    expect(connection.credentials.needsReconnect).toBe(true);
});

// Default deployment configuration; individual policy tests override this store.
jest.mock("../connector-admin-store.mjs", () => ({
    readConnectorAdministration: jest.fn(async () => ({
        revision: 0,
        providers: {},
    })),
}));
