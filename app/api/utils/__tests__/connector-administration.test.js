/** @jest-environment node */
import Connection from "../../models/connector-connection.mjs";
import { getRedisConnection } from "../redis.mjs";
import { getCurrentUser } from "../auth";
import { GET, PATCH } from "../../admin/connectors/route.js";
import { GET as userCatalog } from "../../connectors/route.js";
import {
    getConnectorConfiguration,
    saveConnectorSettings,
    mcpServerEnabled,
} from "../connector-configuration.mjs";
import { readConnectorAdministration } from "../connector-admin-store.mjs";
import { googleAccessToken } from "../google-drive-oauth.mjs";
import { buildMcpAgentConfigForUser } from "../mcp-agent-config.js";

jest.mock("../../models/connector-connection.mjs", () => ({
    __esModule: true,
    default: Object.assign(jest.fn(), { findById: jest.fn() }),
}));
jest.mock("../redis.mjs", () => ({ getRedisConnection: jest.fn() }));
jest.mock("../auth", () => ({ getCurrentUser: jest.fn() }));

const admin = {
    _id: "admin-1",
    role: "admin",
    contextId: "context",
    userId: "admin-1",
};
const originalEnv = { ...process.env };
const originalFetch = global.fetch;
const google = {
    clientId: "registered-id",
    clientSecret: "registered-secret",
    projectNumber: "1234",
    pickerApiKey: "picker-secret",
    allowedDomains: "example.com",
};
let document;
function request(body, origin = "https://dev.example") {
    return new Request("https://dev.example/api/admin/connectors", {
        method: "PATCH",
        headers: { Origin: origin },
        body: JSON.stringify(body),
    });
}
beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
        ...originalEnv,
        MONGO_ENCRYPTION_KEY: Buffer.alloc(96, 7).toString("base64"),
        NEXT_PUBLIC_APP_URL: "https://dev.example",
    };
    for (const key of Object.keys(process.env))
        if (
            /^(GOOGLE_WORKSPACE_|GOOGLE_PICKER_|GOOGLE_CLOUD_|COMPANION_|CORTEX_COMPANION_)/.test(
                key,
            )
        )
            delete process.env[key];
    document = null;
    Connection.findById.mockImplementation(async () => document);
    Connection.mockImplementation((value) => ({
        ...value,
        credentials: {},
        markModified: jest.fn(),
        save: jest.fn(async function () {
            document = this;
        }),
    }));
    getRedisConnection.mockReturnValue({
        set: jest.fn(async () => "OK"),
        eval: jest.fn(async () => 1),
    });
    getCurrentUser.mockResolvedValue(admin);
    global.fetch = jest.fn();
});
afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
});

it("requires a real admin and same-origin save, even on localhost", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    getCurrentUser.mockResolvedValue({ ...admin, role: "user" });
    expect((await GET()).status).toBe(403);
    getCurrentUser.mockResolvedValue(admin);
    expect((await PATCH(request({}, "https://other.example"))).status).toBe(
        403,
    );
    expect(document).toBeNull();
});

function proxyRequest(headers = {}) {
    return new Request("http://0.0.0.0:8080/api/admin/connectors", {
        method: "PATCH",
        headers: {
            origin: "https://dev.example",
            host: "dev.example",
            "x-forwarded-host": "dev.example",
            "x-forwarded-proto": "https",
            ...headers,
        },
        body: JSON.stringify({
            provider: "google",
            revision: 0,
            enabled: true,
            values: {},
        }),
    });
}

it.each([true, false])(
    "saves unchanged settings behind Azure ingress (forwarded host: %s)",
    async (forwardedHost) => {
        delete process.env.NEXT_PUBLIC_APP_URL;
        const req = proxyRequest();
        if (!forwardedHost) req.headers.delete("x-forwarded-host");
        expect((await PATCH(req)).status).toBe(200);
        expect(await readConnectorAdministration()).toMatchObject({
            revision: 1,
            providers: { google: { enabled: true, values: {} } },
        });
    },
);

it.each([
    { origin: "https://other.example" },
    { origin: "http://dev.example" },
    { origin: "https://dev.example:8443" },
    { origin: "https://dev.example/path" },
    { origin: "null" },
    { origin: "" },
    { "x-forwarded-host": "dev.example, attacker.example" },
    { "x-forwarded-host": "attacker.example@dev.example" },
    { "x-forwarded-proto": "https, http" },
])("rejects invalid browser origins behind ingress: %j", async (headers) => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect((await PATCH(proxyRequest(headers))).status).toBe(403);
    expect(document).toBeNull();
});

it("requires an Origin header and honors an explicitly configured site", async () => {
    const req = proxyRequest();
    req.headers.delete("origin");
    expect((await PATCH(req)).status).toBe(403);
    expect(
        (
            await PATCH(
                proxyRequest({
                    origin: "https://other.example",
                    "x-forwarded-host": "other.example",
                }),
            )
        ).status,
    ).toBe(403);
    expect(document).toBeNull();
});

it("encrypts admin credentials, masks responses, and uses saved credentials for token renewal", async () => {
    const response = await PATCH(
        request({
            provider: "google",
            revision: 0,
            enabled: true,
            values: google,
        }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const data = await response.json();
    const visible = data.providers.find((p) => p.id === "google");
    expect(visible).toMatchObject({
        available: true,
        secrets: { clientSecret: true, pickerApiKey: true },
    });
    expect(JSON.stringify(data)).not.toContain("registered-secret");
    expect(JSON.stringify(data)).not.toContain("picker-secret");
    expect(JSON.stringify(document.credentials)).not.toContain(
        "registered-secret",
    );
    const publicData = await (await userCatalog()).json();
    expect(JSON.stringify(publicData)).not.toContain("registered-id");
    expect(publicData.providers[0].values).toBeUndefined();
    global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: "renewed", expires_in: 3600 }),
    });
    const connection = {
        credentials: {
            accessToken: "expired",
            refreshToken: "refresh",
            expiresAt: 0,
            account: { email: "editor@example.com" },
        },
        markModified: jest.fn(),
        save: jest.fn(),
    };
    expect(await googleAccessToken(connection)).toBe("renewed");
    expect(
        new URLSearchParams(global.fetch.mock.calls[0][1].body).get(
            "client_secret",
        ),
    ).toBe("registered-secret");
});

it("preserves blank secrets, clears explicitly, restores deployment defaults, and rejects stale writes", async () => {
    process.env.GOOGLE_WORKSPACE_CLIENT_SECRET = "deployment-secret";
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 0,
        enabled: true,
        values: google,
    });
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 1,
        enabled: true,
        values: { clientSecret: "" },
    });
    expect(
        (await getConnectorConfiguration("google")).values.clientSecret,
    ).toBe("registered-secret");
    await expect(
        saveConnectorSettings(admin, {
            provider: "google",
            revision: 1,
            enabled: false,
            values: {},
        }),
    ).rejects.toMatchObject({ status: 409 });
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 2,
        enabled: false,
        values: { clientSecret: null },
    });
    expect(
        (await getConnectorConfiguration("google")).values.clientSecret,
    ).toBe("");
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 3,
        enabled: true,
        values: {},
        inherit: ["clientSecret"],
    });
    expect(
        (await getConnectorConfiguration("google")).values.clientSecret,
    ).toBe("deployment-secret");
});

it("blocks Google calls and tightened domain access before network requests", async () => {
    const connection = {
        credentials: {
            accessToken: "valid",
            expiresAt: Date.now() + 1000000,
            account: { email: "outsider@other.com" },
        },
    };
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 0,
        enabled: true,
        values: google,
    });
    await expect(googleAccessToken(connection)).rejects.toThrow(
        "google_account_not_allowed",
    );
    await saveConnectorSettings(admin, {
        provider: "google",
        revision: 1,
        enabled: false,
        values: {},
    });
    await expect(googleAccessToken(connection)).rejects.toThrow(
        "connector_provider_disabled",
    );
    expect(global.fetch).not.toHaveBeenCalled();
});

it("removes disabled servers from interactive and unattended agent requests without deleting user connections", async () => {
    await saveConnectorSettings(admin, {
        provider: "github",
        revision: 0,
        enabled: false,
        values: {},
    });
    const user = {
        _id: "user",
        mcpServers: {
            github: {
                url: "https://api.githubcopilot.com/mcp/",
                headers: { Authorization: "Bearer keep" },
            },
            "custom-alias": { url: "https://api.githubcopilot.com/mcp/" },
            other: { url: "https://tools.example/mcp" },
        },
    };
    for (const headless of [false, true]) {
        const result = await buildMcpAgentConfigForUser(user, { headless });
        expect(JSON.parse(result.mcpConfig)).toEqual({
            other: user.mcpServers.other,
        });
        expect(result.mcpAvailableServers || "").not.toContain("github");
    }
    expect(user.mcpServers.github.headers.Authorization).toBe("Bearer keep");
    expect(
        mcpServerEnabled(
            "atlassian",
            { url: "https://api.githubcopilot.com/mcp/" },
            await readConnectorAdministration(),
        ),
    ).toBe(false);
    expect(
        mcpServerEnabled(
            "custom-alias",
            user.mcpServers["custom-alias"],
            await readConnectorAdministration(),
        ),
    ).toBe(false);
});

it("validates custom OAuth registrations and never echoes a retained secret", async () => {
    const entry = {
        url: "https://tools.example/mcp",
        clientId: "id",
        clientSecret: "private",
        issuer: "https://auth.example",
        authorizationEndpoint: "https://auth.example/authorize",
        tokenEndpoint: "https://auth.example/token",
        scopes: ["read"],
    };
    const result = await saveConnectorSettings(admin, {
        provider: "custom",
        revision: 0,
        enabled: true,
        values: {},
        registrations: [entry],
    });
    expect(
        result.providers.find((p) => p.id === "custom").registrations[0],
    ).toMatchObject({ hasSecret: true });
    expect(JSON.stringify(result)).not.toContain("private");
    await expect(
        saveConnectorSettings(admin, {
            provider: "custom",
            revision: 1,
            enabled: true,
            values: {},
            registrations: [
                { ...entry, tokenEndpoint: "https://127.0.0.1/token" },
            ],
        }),
    ).rejects.toThrow("connector_invalid_url");
    expect((await readConnectorAdministration()).revision).toBe(1);
});

it("refuses secret persistence without encryption and rejects invalid field types", async () => {
    delete process.env.MONGO_ENCRYPTION_KEY;
    expect(
        (
            await PATCH(
                request({
                    provider: "google",
                    revision: 0,
                    enabled: true,
                    values: google,
                }),
            )
        ).status,
    ).toBe(503);
    expect(document).toBeNull();
    process.env.MONGO_ENCRYPTION_KEY = Buffer.alloc(96, 7).toString("base64");
    for (const values of [
        { searchEnabled: "false" },
        { allowedDomains: "https://example.com" },
        { projectNumber: "project-name" },
        { arbitrarySecret: "wrong" },
    ]) {
        expect(
            (
                await PATCH(
                    request({
                        provider: "google",
                        revision: 0,
                        enabled: true,
                        values,
                    }),
                )
            ).status,
        ).toBe(400);
    }
    expect(document).toBeNull();
});
