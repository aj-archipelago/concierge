/** @jest-environment node */
import { POST } from "./route";
import {
    readAgentToolsToken,
    runAgentToolOnce,
} from "../utils/agent-tool-capabilities.mjs";
import { executeColleagueTool } from "../utils/colleague-agent-tools";
import { executeGoogleDriveTool } from "../utils/google-drive-tools.mjs";
import { PRODUCT_HELP_VERSION } from "../../../src/content/productHelp";
jest.mock("../utils/google-drive-tools.mjs", () => ({
    executeGoogleDriveTool: jest.fn(async () => ({ files: [] })),
}));
jest.mock("../../../src/db.mjs", () => ({ connectToDatabase: jest.fn() }));
jest.mock("../models/user.mjs", () => ({
    __esModule: true,
    default: {
        findById: () => ({
            lean: async () => ({ _id: "owner", contextId: "context" }),
        }),
    },
}));
jest.mock("../utils/colleagues.js", () => ({
    requireColleague: async (_user, id) => ({ id }),
}));
jest.mock("../utils/agent-tool-capabilities.mjs", () => ({
    readAgentToolsToken: jest.fn(),
    runAgentToolOnce: jest.fn((_token, _call, action) => action()),
}));
jest.mock("../utils/colleague-agent-tools", () => ({
    executeColleagueTool: jest.fn(async () => Response.json({ success: true })),
}));
jest.mock("../models/assistant-message.mjs", () => ({
    __esModule: true,
    default: { exists: jest.fn() },
}));
const request = (body = {}) =>
    new Request("http://localhost/api/agent-tools", {
        method: "POST",
        headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
beforeEach(() => {
    jest.clearAllMocks();
    readAgentToolsToken.mockResolvedValue({
        userId: "owner",
        contextId: "context",
        entityId: "rowan",
    });
});
it("returns localized product help with trusted execution context", async () => {
    readAgentToolsToken.mockResolvedValue({
        userId: "owner",
        contextId: "context",
        entityId: "rowan",
        taskId: "bound-task",
        chatId: "bound-chat",
    });
    const body = {
        entityId: "rowan",
        contextId: "context",
        tool: "readproducthelp",
        args: { topic: "start", locale: "ar", taskId: "forged-task" },
    };
    const response = await POST(request(body));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(
        expect.objectContaining({
            version: PRODUCT_HELP_VERSION,
            locale: "ar",
            staticGuidance: true,
            context: expect.objectContaining({
                assistantId: "rowan",
                taskId: "bound-task",
                chatId: "bound-chat",
            }),
            entries: [
                expect.objectContaining({
                    id: "start",
                    title: "كيف أبدأ مهمة؟",
                    route: "/tasks",
                }),
            ],
        }),
    );
    expect(runAgentToolOnce).not.toHaveBeenCalled();
    expect(executeColleagueTool).not.toHaveBeenCalled();
    expect((await POST(request({ ...body, entityId: "foreign" }))).status).toBe(
        403,
    );
});
it("rejects absent or expired capabilities without invoking tools", async () => {
    readAgentToolsToken.mockResolvedValue(null);
    expect((await POST(request())).status).toBe(401);
    expect(executeColleagueTool).not.toHaveBeenCalled();
});
it.each([
    { entityId: "finch", contextId: "context" },
    { entityId: "rowan", contextId: "foreign" },
])("rejects identity changes in the request body", async (body) => {
    expect((await POST(request(body))).status).toBe(403);
    expect(executeColleagueTool).not.toHaveBeenCalled();
});
it("executes only under the identity stored in the capability", async () => {
    expect(
        (
            await POST(
                request({
                    entityId: "rowan",
                    contextId: "context",
                    tool: "readcolleaguesettings",
                    callId: "request:call",
                }),
            )
        ).status,
    ).toBe(200);
    expect(runAgentToolOnce).toHaveBeenCalled();
    expect(executeColleagueTool).toHaveBeenCalledWith(
        expect.objectContaining({
            user: { _id: "owner", contextId: "context" },
            entity: { id: "rowan" },
        }),
    );
});

it("executes Google reads with bound identities and without cached source results", async () => {
    const body = {
        entityId: "rowan",
        contextId: "context",
        tool: "googledrive",
        callId: "request:call",
        args: { operation: "search", userId: "foreign", entityId: "other" },
    };
    expect((await POST(request(body))).status).toBe(200);
    expect((await POST(request(body))).status).toBe(200);
    expect(runAgentToolOnce).not.toHaveBeenCalled();
    expect(executeGoogleDriveTool).toHaveBeenCalledTimes(2);
    expect(executeGoogleDriveTool).toHaveBeenCalledWith(
        expect.objectContaining({
            user: { _id: "owner", contextId: "context" },
            entity: { id: "rowan" },
        }),
    );
    expect((await POST(request({ ...body, entityId: "foreign" }))).status).toBe(
        403,
    );
    expect(executeGoogleDriveTool).toHaveBeenCalledTimes(2);
});

it("checks only replies belonging to the capability's current background turn", async () => {
    const { default: messages } = await import(
        "../models/assistant-message.mjs"
    );
    const binding = {
        userId: "owner",
        contextId: "context",
        entityId: "rowan",
        taskId: "bound",
        turn: 3,
    };
    const body = {
        tool: "assistantreplystatus",
        entityId: "rowan",
        contextId: "context",
        args: { taskId: "other", turn: 1 },
    };
    readAgentToolsToken.mockResolvedValue(binding);
    messages.exists
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ _id: "receipt" });
    expect(await (await POST(request(body))).json()).toEqual({ ready: true });
    expect(messages.exists).toHaveBeenNthCalledWith(1, {
        owner: "owner",
        sourceTaskId: "bound",
        sourceTurn: 3,
        fromEntityId: "rowan",
        status: "pending",
    });
    messages.exists.mockResolvedValueOnce({ _id: "pending" });
    expect(await (await POST(request(body))).json()).toEqual({ ready: false });
    readAgentToolsToken.mockResolvedValue({ ...binding, anchor: true });
    expect(await (await POST(request(body))).json()).toEqual({ ready: false });
    expect(messages.exists).toHaveBeenCalledTimes(3);
});

it("restricts applet capabilities to reading the bound user's skills", async () => {
    readAgentToolsToken.mockResolvedValue({
        userId: "owner",
        contextId: "context",
        entityId: "rowan",
        skillsOnly: true,
    });
    const body = { entityId: "rowan", contextId: "context" };
    for (const tool of [
        "createskill",
        "editskill",
        "googledrive",
        "assistantreplystatus",
        "media",
        "manageassistantmaterials",
    ]) {
        expect((await POST(request({ ...body, tool }))).status).toBe(403);
    }
    expect(executeColleagueTool).not.toHaveBeenCalled();
    expect((await POST(request({ ...body, tool: "loadskill" }))).status).toBe(
        200,
    );
});
