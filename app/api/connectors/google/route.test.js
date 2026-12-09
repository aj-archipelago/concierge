/** @jest-environment node */
import { GET, PATCH, POST, DELETE } from "./route.js";
import { getCurrentUser } from "../../utils/auth";
import { withConnectorConnection } from "../../utils/connector-store.mjs";
import { createGoogleDriveClient } from "../../utils/google-drive-client.mjs";
import { requireColleague } from "../../utils/colleagues.js";
import Connection from "../../models/connector-connection.mjs";
import Activity from "../../models/connector-activity.mjs";

jest.mock("../../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../utils/connector-store.mjs", () => ({
    ...jest.requireActual("../../utils/connector-store.mjs"),
    withConnectorConnection: jest.fn(),
    saveConnection: jest.fn(),
}));
jest.mock("../../utils/google-drive-client.mjs", () => ({
    ...jest.requireActual("../../utils/google-drive-client.mjs"),
    createGoogleDriveClient: jest.fn(),
}));
jest.mock("../../utils/colleagues.js", () => ({ requireColleague: jest.fn() }));
jest.mock("../../utils/redis.mjs", () => ({ getRedisConnection: jest.fn() }));
jest.mock("../../models/connector-connection.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn() },
}));
jest.mock("../../models/connector-activity.mjs", () => ({
    __esModule: true,
    default: { find: jest.fn() },
}));
let connection;
let client;
const originalEnv = { ...process.env };
const request = (body) => ({ json: async () => body });
beforeEach(() => {
    jest.clearAllMocks();
    process.env.GOOGLE_WORKSPACE_CLIENT_ID = "client";
    process.env.GOOGLE_WORKSPACE_CLIENT_SECRET = "secret";
    process.env.GOOGLE_PICKER_API_KEY = "browser-key";
    process.env.GOOGLE_CLOUD_PROJECT_NUMBER = "1234";
    getCurrentUser.mockResolvedValue({
        _id: "user-1",
        userId: "user-1",
        contextId: "context-1",
    });
    connection = {
        credentials: {
            accessToken: "private-access",
            refreshToken: "private-refresh",
            expiresAt: Date.now() + 3600000,
            account: { email: "editor@example.com" },
        },
        settings: {
            mode: "search",
            selectedFiles: [{ id: "file-123", name: "Brief" }],
        },
    };
    Connection.findById.mockResolvedValue(connection);
    Activity.find.mockReturnValue({
        sort: () => ({ limit: () => ({ lean: async () => [] }) }),
    });
    withConnectorConnection.mockImplementation(
        async (_user, _provider, action) => action(connection),
    );
    client = {
        file: jest.fn(async (id) => ({
            id,
            name: "File",
            isAppAuthorized: true,
            mimeType: "text/plain",
        })),
    };
    createGoogleDriveClient.mockReturnValue(client);
});
afterEach(() => {
    process.env = { ...originalEnv };
});

it("requires a signed-in user for every browser connection endpoint", async () => {
    getCurrentUser.mockResolvedValue({
        _id: "anonymous",
        userId: "anonymous",
        contextId: "anonymous",
    });
    for (const result of [
        await GET(),
        await PATCH(request({ action: "remove", fileId: "file-123" })),
        await POST(),
        await DELETE(),
    ])
        expect(result.status).toBe(401);
    expect(withConnectorConnection).not.toHaveBeenCalled();
});

it("keeps tokens out of status responses and exposes only the access token to Picker", async () => {
    const status = await GET();
    expect(status.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(await status.json())).not.toContain("private-");
    const picker = await POST();
    expect(await picker.json()).toEqual({
        accessToken: "private-access",
        appId: "1234",
        developerKey: "browser-key",
    });
    expect(picker.headers.get("cache-control")).toBe("no-store");
});

it("does not turn a broadly readable file into an editable selection without Google's Picker grant", async () => {
    client.file.mockResolvedValue({
        id: "other-123",
        name: "Private",
        isAppAuthorized: false,
    });
    const response = await PATCH(
        request({ action: "select", fileIds: ["other-123"] }),
    );
    expect(response.status).toBe(403);
    expect(connection.settings.selectedFiles).toEqual([
        { id: "file-123", name: "Brief" },
    ]);
});

it("removes selections locally without deleting the source and checks assistant membership", async () => {
    const result = await PATCH(
        request({ action: "remove", fileId: "file-123" }),
    );
    expect(result.status).toBe(200);
    expect(connection.settings.selectedFiles).toEqual([]);
    expect(client.file).not.toHaveBeenCalled();
    requireColleague.mockRejectedValueOnce(
        Object.assign(new Error("foreign"), { status: 404 }),
    );
    expect(
        (
            await PATCH(
                request({
                    action: "access",
                    entityId: "foreign",
                    access: "share",
                }),
            )
        ).status,
    ).toBe(404);
    expect(connection.settings.assistants).toBeUndefined();
});

// Default deployment configuration; individual policy tests override this store.
jest.mock("../../utils/connector-admin-store.mjs", () => ({
    readConnectorAdministration: jest.fn(async () => ({
        revision: 0,
        providers: {},
    })),
}));
