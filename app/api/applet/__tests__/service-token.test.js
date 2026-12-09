/**
 * @jest-environment node
 */

/* eslint-disable import/first */

jest.mock("../../utils/auth.js", () => ({
    getCurrentUser: jest.fn(),
}));

jest.mock("../access.js", () => ({
    validateAppletAccess: jest.fn(() => null),
}));

jest.mock("../../models/applet.js", () => ({
    __esModule: true,
    default: {
        findById: jest.fn(() => ({
            select: jest.fn().mockReturnValue({
                lean: jest.fn().mockResolvedValue(null),
            }),
        })),
        updateOne: jest.fn(),
    },
}));

import { POST } from "../service-token/route.js";
import { POST as exchange } from "../../auth/atlassian/exchange/route.js";
import { POST as init } from "../../auth/atlassian/applet-init/route.js";
import { readConnectorAdministration } from "../../utils/connector-admin-store.mjs";

const mockRecord = { credentials: {}, settings: {} };
let mockStoredUser;
jest.mock("../../utils/connector-store.mjs", () => ({
    ...jest.requireActual("../../utils/connector-store.mjs"),
    withConnectorConnection: async (_user, _provider, use) => use(mockRecord),
    saveConnection: jest.fn(async () => {}),
}));
jest.mock("../../models/user.mjs", () => ({
    __esModule: true,
    default: { findById: () => ({ select: async () => mockStoredUser }) },
}));
import { getCurrentUser } from "../../utils/auth.js";

function makeRequest(body) {
    return {
        json: jest.fn().mockResolvedValue(body),
    };
}

function makeUser(mcpServers) {
    return (mockStoredUser = {
        _id: "user-1",
        mcpServers,
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(true),
    });
}

describe("POST /api/applet/service-token", () => {
    const originalFetch = global.fetch;
    const originalEnv = process.env;

    beforeEach(() => {
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        jest.spyOn(console, "error").mockImplementation(() => {});
        mockRecord.credentials = {};
        mockRecord.settings = {};
        process.env = {
            ...originalEnv,
            NEXT_PUBLIC_ATLASSIAN_CLIENT_ID: "atlassian-client",
            JIRA_CLIENT_SECRET: "atlassian-secret",
        };
    });

    afterEach(() => {
        global.fetch = originalFetch;
        process.env = originalEnv;
        jest.restoreAllMocks();
    });

    it("refreshes the Atlassian service-token alias without overwriting MCP credentials", async () => {
        const now = Date.now();
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: jest.fn().mockResolvedValue({
                access_token: "rest-new-token",
                refresh_token: "rest-new-refresh",
                expires_in: 3600,
            }),
        });
        const user = makeUser({
            atlassian: {
                type: "streamable-http",
                url: "https://mcp.atlassian.com/v1/mcp",
                headers: {
                    Authorization: "Bearer mcp-token",
                    "X-Atlassian-Cloud-Id": "cloud-1",
                },
                cloudId: "cloud-1",
                refreshToken: "mcp-refresh",
                mcpClientId: "mcp-client",
                expiresAt: now + 3600,
            },
            atlassian_api: {
                type: "streamable-http",
                url: "https://mcp.atlassian.com/v1/mcp",
                headers: {
                    Authorization: "Bearer rest-old-token",
                },
                cloudId: "cloud-1",
                refreshToken: "rest-refresh",
                expiresAt: now - 1000,
            },
        });
        getCurrentUser.mockResolvedValue(user);

        const response = await POST(
            makeRequest({
                service: "atlassian",
                appletId: "507f191e810c19729de860ea",
            }),
        );
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.token).toBe("Bearer rest-new-token");
        expect(global.fetch).toHaveBeenCalledWith(
            "https://auth.atlassian.com/oauth/token",
            expect.objectContaining({
                method: "POST",
                body: expect.stringContaining("rest-refresh"),
            }),
        );
        expect(user.mcpServers.atlassian.headers.Authorization).toBe(
            "Bearer mcp-token",
        );
        expect(user.mcpServers.atlassian.refreshToken).toBe("mcp-refresh");
        expect(mockRecord.credentials.headers.Authorization).toBe(
            "Bearer rest-new-token",
        );
        expect(mockRecord.credentials.refreshToken).toBe("rest-new-refresh");
        expect(user.save).not.toHaveBeenCalled();
    });
    it("keeps the Jira grant after an MCP reconnect and the MCP grant after Jira consent", async () => {
        const user = makeUser({});
        getCurrentUser.mockResolvedValue(user);
        global.fetch = jest.fn(async (url) => ({
            ok: true,
            json: async () =>
                url.includes("accessible-resources")
                    ? [{ id: "site" }]
                    : {
                          access_token: url.includes("cf.mcp") ? "mcp" : "jira",
                          refresh_token: "refresh",
                          expires_in: 3600,
                      },
        }));
        const rest = () =>
            exchange(
                makeRequest({
                    code: "code",
                    redirectUri: "https://concierge.test/code/jira",
                }),
            );
        const mcp = () => {
            user.mcpOAuthPending = {
                clientId: "mcp-id",
                codeVerifier: "verifier",
                redirectUri: "https://concierge.test/code/jira",
            };
            return exchange(
                makeRequest({
                    code: "code",
                    redirectUri: user.mcpOAuthPending.redirectUri,
                    isMcp21: true,
                }),
            );
        };
        expect((await rest()).status).toBe(200);
        expect((await mcp()).status).toBe(200);
        expect((await rest()).status).toBe(200);
        expect(user.mcpServers.atlassian.headers.Authorization).toBe(
            "Bearer mcp",
        );
        const response = await POST(
            makeRequest({
                service: "atlassian",
                appletId: "507f191e810c19729de860ea",
            }),
        );
        expect(await response.json()).toMatchObject({
            token: "Bearer jira",
            metadata: { cloudId: "site" },
        });
    });

    it("reopens applet consent for a historical MCP token copied into the REST alias", async () => {
        const mcp = {
            mcpClientId: "mcp",
            cloudId: "site",
            headers: { Authorization: "Bearer mcp" },
        };
        getCurrentUser.mockResolvedValue(
            makeUser({ atlassian: mcp, atlassian_api: mcp }),
        );
        global.fetch = jest.fn();
        const response = await POST(
            makeRequest({
                service: "atlassian",
                appletId: "507f191e810c19729de860ea",
            }),
        );
        expect(response.status).toBe(404);
        expect(await response.json()).toMatchObject({
            code: "SERVICE_NOT_CONNECTED",
            connectInfo: { mcpOAuthInit: "/api/auth/atlassian/applet-init" },
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it("starts applet consent using the admin registration", async () => {
        delete process.env.NEXT_PUBLIC_ATLASSIAN_CLIENT_ID;
        getCurrentUser.mockResolvedValue(makeUser({}));
        readConnectorAdministration.mockResolvedValueOnce({
            providers: { atlassian: { values: { clientId: "admin-client" } } },
        });
        const response = await init({
            ...makeRequest({ redirectUri: "https://concierge.test/code/jira" }),
            url: "https://concierge.test/api/auth/atlassian/applet-init",
            headers: new Headers({
                host: "concierge.test",
                "x-forwarded-proto": "https",
            }),
        });
        expect(response.status).toBe(200);
        expect(
            new URL((await response.json()).authorizeUrl).searchParams.get(
                "client_id",
            ),
        ).toBe("admin-client");
    });
});

// Default deployment configuration; individual policy tests override this store.
jest.mock("../../utils/connector-admin-store.mjs", () => ({
    readConnectorAdministration: jest.fn(async () => ({
        revision: 0,
        providers: {},
    })),
}));
