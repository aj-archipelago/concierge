/** @jest-environment node */
import { refreshMcpServerConfig } from "../mcp-token-refresh.js";
import { buildMcpAgentConfigForUser } from "../mcp-agent-config.js";

const server = {
    type: "streamable-http",
    authType: "oauth2",
    url: "https://mcp.amplitude.com/mcp",
    oauthTokenEndpoint: "https://mcp.amplitude.com/token",
    mcpClientId: "public-client",
    refreshToken: "old-refresh",
    headers: { Authorization: "Bearer old-token", "X-Workspace": "workspace" },
    expiresAt: 1000,
};

describe("custom MCP OAuth renewal", () => {
    const originalFetch = global.fetch;
    const originalEnv = process.env;
    beforeEach(() => {
        process.env = { ...originalEnv, NODE_ENV: "production" };
        delete process.env.MCP_ALLOW_PRIVATE_URLS;
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                access_token: "new-token",
                refresh_token: "rotated-refresh",
                expires_in: 3600,
            }),
        });
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
    });
    afterEach(() => {
        global.fetch = originalFetch;
        process.env = originalEnv;
        jest.restoreAllMocks();
    });

    it("uses the saved endpoint and public client, rotates tokens and preserves custom headers", async () => {
        const result = await refreshMcpServerConfig(
            "custom-amplitude",
            server,
            { now: 2000 },
        );
        expect(result).toMatchObject({
            refreshed: true,
            config: {
                ...server,
                headers: {
                    Authorization: "Bearer new-token",
                    "X-Workspace": "workspace",
                },
                refreshToken: "rotated-refresh",
                expiresAt: 3602000,
            },
        });
        const [url, request] = global.fetch.mock.calls[0];
        expect(url).toBe(server.oauthTokenEndpoint);
        expect(request).toMatchObject({
            method: "POST",
            redirect: "error",
            signal: expect.any(AbortSignal),
        });
        expect(Object.fromEntries(new URLSearchParams(request.body))).toEqual({
            grant_type: "refresh_token",
            refresh_token: "old-refresh",
            client_id: "public-client",
            resource: server.url,
        });
        expect(server.headers.Authorization).toBe("Bearer old-token");
    });

    it("retains the refresh token when the provider does not rotate it", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ access_token: "new-token", expires_in: 60 }),
        });
        const result = await refreshMcpServerConfig(
            "custom-amplitude",
            server,
            { now: 2000 },
        );
        expect(result.config.refreshToken).toBe("old-refresh");
        expect(result.config.expiresAt).toBe(62000);
    });

    it.each([false, true])(
        "persists and passes the new credentials to chat/worker configuration (headless=%s)",
        async (headless) => {
            const user = {
                mcpServers: { "custom-amplitude": server },
                markModified: jest.fn(),
                save: jest.fn(),
            };
            const config = await buildMcpAgentConfigForUser(user, { headless });
            expect(
                JSON.parse(config.mcpConfig)["custom-amplitude"].headers
                    .Authorization,
            ).toBe("Bearer new-token");
            expect(user.mcpServers["custom-amplitude"].refreshToken).toBe(
                "rotated-refresh",
            );
            expect(config.refreshedMcpServers).toEqual(["custom-amplitude"]);
            expect(user.markModified).toHaveBeenCalledWith("mcpServers");
            expect(user.save).toHaveBeenCalledTimes(1);
        },
    );

    it.each([false, true])(
        "preserves a failed connection for reconnect and excludes it from headless execution (headless=%s)",
        async (headless) => {
            global.fetch.mockResolvedValue({
                ok: false,
                json: async () => ({ error: "invalid_grant" }),
            });
            const user = {
                mcpServers: { "custom-amplitude": server },
                save: jest.fn(),
            };
            const config = await buildMcpAgentConfigForUser(user, { headless });
            expect(config.unavailableMcpServers).toEqual([
                expect.objectContaining({
                    serverKey: "custom-amplitude",
                    reason: "refresh_failed",
                }),
            ]);
            expect(JSON.parse(config.mcpConfig)).toEqual(
                headless ? null : { "custom-amplitude": server },
            );
            expect(user.mcpServers["custom-amplitude"]).toBe(server);
            expect(user.save).not.toHaveBeenCalled();
        },
    );

    it.each([
        { oauthTokenEndpoint: undefined },
        { mcpClientId: undefined },
        { authType: "bearer" },
        { refreshToken: undefined },
    ])(
        "does not guess missing legacy OAuth metadata or renew manual tokens: %j",
        async (overrides) => {
            const result = await refreshMcpServerConfig("custom-amplitude", {
                ...server,
                ...overrides,
            });
            expect(result.refreshed).toBe(false);
            expect(global.fetch).not.toHaveBeenCalled();
        },
    );

    it.each([
        "http://mcp.amplitude.com/token",
        "https://127.0.0.1/token",
        "https://169.254.169.254/token",
        "https://[::1]/token",
    ])(
        "rejects unsafe token endpoint %s before sending credentials",
        async (oauthTokenEndpoint) => {
            const result = await refreshMcpServerConfig("custom-amplitude", {
                ...server,
                oauthTokenEndpoint,
            });
            expect(result).toMatchObject({
                refreshed: false,
                reason: "refresh_failed",
            });
            expect(global.fetch).not.toHaveBeenCalled();
        },
    );

    it("retains credentials if fetch rejects a redirect", async () => {
        global.fetch.mockImplementation(async (_url, options) => {
            if (options.redirect === "error")
                throw new TypeError("unexpected redirect");
            throw new Error("Credentials must never follow redirects");
        });
        const result = await refreshMcpServerConfig("custom-amplitude", server);
        expect(result).toMatchObject({
            refreshed: false,
            reason: "refresh_failed",
            config: server,
        });
        expect(result.error.message).toBe("unexpected redirect");
    });

    it("keeps the prior credentials when the token response is malformed", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ expires_in: 60 }),
        });
        const result = await refreshMcpServerConfig("custom-amplitude", server);
        expect(result).toMatchObject({
            refreshed: false,
            reason: "refresh_failed",
            config: server,
        });
    });

    it("does not renew an unexpired connection outside the refresh window", async () => {
        const user = {
            mcpServers: {
                "custom-amplitude": {
                    ...server,
                    expiresAt: Date.now() + 3600000,
                },
            },
            save: jest.fn(),
        };
        await buildMcpAgentConfigForUser(user);
        expect(global.fetch).not.toHaveBeenCalled();
        expect(user.save).not.toHaveBeenCalled();
    });
});

jest.mock("../connector-admin-store.mjs", () => ({
    readConnectorAdministration: jest.fn(async () => ({
        revision: 0,
        providers: {},
    })),
}));
