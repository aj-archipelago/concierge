/** @jest-environment node */
import { manageTaskPublication, endpointId } from "../task-publication";
import { manageAssistantTaskConnections } from "../assistant-task-connections.js";
import { findAutomationForUser } from "../../automations/utils.js";
import TaskPublication from "../../models/task-publication";
import AssistantTaskConnections from "../../models/assistant-task-connections.js";
import { requireColleague } from "../colleagues.js";
import Workspace from "../../models/workspace";
import User from "../../models/user.mjs";
jest.mock("../../automations/utils.js", () => ({
    findAutomationForUser: jest.fn(),
}));
jest.mock("../../models/task-publication", () => ({
    find: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
}));
jest.mock("../../models/pathway", () => ({ findOne: jest.fn() }));
jest.mock("../../models/workspace", () => ({
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(async () => null),
}));
jest.mock("../../models/user.mjs", () => ({
    find: jest.fn(() => ({
        select: () => ({ lean: async () => [] }),
    })),
    exists: jest.fn(async () => null),
}));
jest.mock("../colleagues.js", () => ({ requireColleague: jest.fn() }));
jest.mock("../../models/assistant-task-connections.js", () => ({
    __esModule: true,
    default: {
        findOne: jest.fn(),
        updateOne: jest.fn(),
        deleteOne: jest.fn(),
    },
    findAssistantTaskConnections: async () => null,
}));
const user = {
    _id: "owner",
    userId: "entra-owner-id",
    username: "Owner",
    contextId: "publisher-context",
    mcpServers: {
        jira: { url: "https://example.org", type: "streamable-http" },
        desktop: { type: "local-companion" },
    },
};
const task = { _id: "task", entityId: "assistant" };
beforeEach(() => {
    jest.clearAllMocks();
    findAutomationForUser.mockResolvedValue(task);
});
test("owner can bind and remove an existing Workspace without changing its definition", async () => {
    const result = await manageTaskPublication(user, "task", "PUT", {
        pathwayName: "weekly_updates",
        connectorKeys: ["jira"],
    });
    expect(result.pathwayName).toBe("weekly_updates");
    expect(result.bridgeToken).toBeUndefined();
    expect(TaskPublication.updateOne).toHaveBeenCalledWith(
        {
            _id: endpointId("owner", "weekly_updates"),
            owner: "owner",
            automationId: "task",
        },
        expect.objectContaining({
            $set: expect.objectContaining({
                ownerContextId: user.contextId,
                assistantId: task.entityId,
            }),
        }),
        { upsert: true },
    );
    await manageTaskPublication(user, "task", "DELETE", {
        pathwayName: "weekly_updates",
    });
    expect(TaskPublication.deleteOne).toHaveBeenCalledWith({
        _id: endpointId("owner", "weekly_updates"),
        owner: "owner",
        automationId: "task",
    });
});
test("a shared editor cannot publish, even when naming the owner's task", async () => {
    findAutomationForUser.mockResolvedValue(null);
    await expect(
        manageTaskPublication({ ...user, _id: "editor" }, "task", "PUT", {
            pathwayName: "name",
        }),
    ).rejects.toMatchObject({ status: 404 });
    expect(TaskPublication.updateOne).not.toHaveBeenCalled();
});
test("unknown and desktop connectors cannot be delegated", async () => {
    for (const key of ["missing", "desktop", "atlassian_api"])
        await expect(
            manageTaskPublication(user, "task", "PUT", {
                pathwayName: "name",
                connectorKeys: [key],
            }),
        ).rejects.toMatchObject({ status: 400 });
});
test("a concurrent binding cannot overwrite another Task's claim", async () => {
    TaskPublication.updateOne.mockRejectedValueOnce(
        Object.assign(new Error(), { code: 11000 }),
    );
    await expect(
        manageTaskPublication(user, "task", "PUT", { pathwayName: "name" }),
    ).rejects.toMatchObject({ status: 409 });
    expect(endpointId("first", "name")).not.toEqual(
        endpointId("second", "name"),
    );
});
test("missing Cosmos collections (NamespaceNotFound / code 26) degrade cleanly on reads and deletes", async () => {
    const nsNotFound = Object.assign(new Error("NamespaceNotFound"), {
        code: 26,
    });
    TaskPublication.find.mockReturnValueOnce({
        select: () => ({ lean: async () => Promise.reject(nsNotFound) }),
    });
    Workspace.find.mockReturnValueOnce({
        select: () => ({
            populate: () => ({ lean: async () => [] }),
        }),
    });
    const listed = await manageTaskPublication(user, "task", "GET");
    expect(listed.endpoints).toEqual([]);
    expect(listed.connectors).toEqual(["jira"]);

    TaskPublication.deleteOne.mockRejectedValueOnce(nsNotFound);
    expect(
        await manageTaskPublication(user, "task", "DELETE", {
            pathwayName: "weekly_updates",
        }),
    ).toEqual({ unpublished: true });

    requireColleague.mockResolvedValue({ id: "assistant", isOwner: true });
    AssistantTaskConnections.findOne.mockReturnValueOnce({
        lean: async () => Promise.reject(nsNotFound),
    });
    expect(
        await manageAssistantTaskConnections(user, "assistant", "GET"),
    ).toEqual({ available: ["jira"], connectorKeys: [] });

    AssistantTaskConnections.deleteOne.mockRejectedValueOnce(nsNotFound);
    expect(
        await manageAssistantTaskConnections(user, "assistant", "PUT", []),
    ).toEqual({ available: ["jira"], connectorKeys: [] });
});

test("ignores dormant legacy duplicate accounts without published Workspaces, but blocks conflicting active publishers", async () => {
    User.find.mockReturnValueOnce({
        select: () => ({
            lean: async () => [{ _id: "legacy-owner-id" }],
        }),
    });
    Workspace.exists.mockResolvedValueOnce(null);

    const published = await manageTaskPublication(user, "task", "PUT", {
        pathwayName: "weekly_updates",
    });
    expect(published.pathwayName).toBe("weekly_updates");
    expect(User.find).toHaveBeenCalledWith(
        expect.objectContaining({
            _id: { $ne: "owner" },
            userId: { $ne: "entra-owner-id" },
        }),
    );
    expect(Workspace.exists).toHaveBeenCalledWith({
        owner: { $in: ["legacy-owner-id"] },
        published: true,
    });

    User.find.mockReturnValueOnce({
        select: () => ({
            lean: async () => [{ _id: "other-active-owner" }],
        }),
    });
    Workspace.exists.mockResolvedValueOnce({ _id: "published-ws" });

    await expect(
        manageTaskPublication(user, "task", "PUT", {
            pathwayName: "weekly_updates",
        }),
    ).rejects.toMatchObject({
        status: 409,
        message: "This publisher name belongs to multiple accounts",
    });
});
