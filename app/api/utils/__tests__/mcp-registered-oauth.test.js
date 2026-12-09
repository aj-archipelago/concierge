/** @jest-environment node */
import {
    exchangeMcpOAuthCode,
    getRegisteredMcpOAuthClient,
} from "../mcpOAuth.js";
import { refreshMcpServerConfig } from "../mcp-token-refresh.js";

const originalFetch = global.fetch;
const old = process.env.MCP_OAUTH_CLIENTS;
const resource = "https://mcp.example.com/mcp";
const registration = {
    issuer: "https://auth.example.com",
    clientId: "registered-id",
    clientSecret: "registered-secret",
    authorizationEndpoint: "https://auth.example.com/authorize",
    tokenEndpoint: "https://auth.example.com/token",
    scopes: ["read", "offline_access"],
};
beforeEach(() => {
    process.env.MCP_OAUTH_CLIENTS = JSON.stringify({
        [resource]: registration,
    });
    global.fetch = jest.fn(
        async () =>
            new Response(
                JSON.stringify({ access_token: "renewed", expires_in: 3600 }),
            ),
    );
});
afterEach(() => {
    global.fetch = originalFetch;
    if (old === undefined) delete process.env.MCP_OAUTH_CLIENTS;
    else process.env.MCP_OAUTH_CLIENTS = old;
});

it("uses exact administrator-registered resource URLs without exposing secrets in saved state", async () => {
    expect((await getRegisteredMcpOAuthClient(resource)).clientId).toBe(
        "registered-id",
    );
    expect(await getRegisteredMcpOAuthClient(`${resource}/other`)).toBeNull();
    await exchangeMcpOAuthCode({
        pending: {
            registeredResourceUrl: resource,
            resourceUrl: resource,
            tokenEndpoint: registration.tokenEndpoint,
            clientId: registration.clientId,
            redirectUri: "https://concierge.example/code/mcp",
            codeVerifier: "verifier",
        },
        code: "code",
    });
    const options = global.fetch.mock.calls[0][1];
    expect(new URLSearchParams(options.body).get("client_secret")).toBe(
        "registered-secret",
    );
    expect(options.redirect).toBe("error");
});

it("renews generic OAuth connectors and retains a refresh token when the provider omits one", async () => {
    const result = await refreshMcpServerConfig("custom-example", {
        url: resource,
        authType: "oauth2",
        mcpClientId: registration.clientId,
        oauthTokenEndpoint: registration.tokenEndpoint,
        registeredResourceUrl: resource,
        refreshToken: "old-refresh",
        headers: { "X-Workspace": "team" },
    });
    expect(result.refreshed).toBe(true);
    expect(result.config).toMatchObject({
        refreshToken: "old-refresh",
        headers: { Authorization: "Bearer renewed", "X-Workspace": "team" },
    });
    expect(result.config.clientSecret).toBeUndefined();
});

it("refuses changed registrations and private token endpoints before sending credentials", async () => {
    const base = {
        url: resource,
        authType: "oauth2",
        mcpClientId: "different-client",
        oauthTokenEndpoint: registration.tokenEndpoint,
        registeredResourceUrl: resource,
        refreshToken: "old-refresh",
    };
    expect(
        (await refreshMcpServerConfig("custom-example", base)).refreshed,
    ).toBe(false);
    expect(
        (
            await refreshMcpServerConfig("custom-example", {
                ...base,
                registeredResourceUrl: undefined,
                oauthTokenEndpoint: "http://127.0.0.1/token",
            })
        ).refreshed,
    ).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
});

// Default deployment configuration; individual policy tests override this store.
jest.mock("../connector-admin-store.mjs", () => ({
    readConnectorAdministration: jest.fn(async () => ({
        revision: 0,
        providers: {},
    })),
}));
