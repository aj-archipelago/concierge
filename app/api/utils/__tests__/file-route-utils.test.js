/**
 * @jest-environment node
 */

jest.mock("../../models/workspace.js", () => ({
    __esModule: true,
    default: {
        findOne: jest.fn(),
    },
}));

const Workspace = require("../../models/workspace.js").default;
const { resolveAuthorizedMediaRouting } = require("../file-route-utils.js");

const createSelectQuery = (value) => ({
    select: jest.fn().mockResolvedValue(value),
});

describe("resolveAuthorizedMediaRouting", () => {
    const user = {
        _id: "mongo-user-1",
        contextId: "user-context-1",
    };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("returns user-scoped chat routing by default", async () => {
        const result = await resolveAuthorizedMediaRouting({
            user,
            routingInput: {
                chatId: "chat-123",
                fileScope: "chat",
            },
        });

        expect(result.routingParams).toEqual({
            contextId: "user-context-1",
            userId: "user-context-1",
            chatId: "chat-123",
            fileScope: "chat",
        });
    });

    it("treats a foreign contextId-only request as workspace-shared routing", async () => {
        Workspace.findOne.mockReturnValue(
            createSelectQuery({ _id: "workspace-123" }),
        );

        const result = await resolveAuthorizedMediaRouting({
            user,
            routingInput: {
                contextId: "workspace-123",
            },
        });

        expect(Workspace.findOne).toHaveBeenCalledWith({
            _id: "workspace-123",
            owner: "mongo-user-1",
        });
        expect(result.routingParams).toEqual({
            contextId: "workspace-123",
            workspaceId: "workspace-123",
            fileScope: "workspace-shared-legacy",
        });
    });

    it("allows authenticated users to read style-guide-check files without a Workspace doc", async () => {
        const result = await resolveAuthorizedMediaRouting({
            user,
            action: "read",
            routingInput: {
                workspaceId: "style-guide-check",
                fileScope: "workspace-shared-legacy",
            },
        });

        expect(Workspace.findOne).not.toHaveBeenCalled();
        expect(result.routingParams).toEqual({
            contextId: "style-guide-check",
            workspaceId: "style-guide-check",
            fileScope: "workspace-shared-legacy",
        });
    });

    it("authorizes the shared read target from the style checker file plan", async () => {
        const {
            buildFileAccessPlan,
        } = require("../../../../src/utils/fileAccessPlanUtils.js");
        const [target] = buildFileAccessPlan({
            workspaceId: "style-guide-check",
            workspaceWritable: false,
            userContextId: user.contextId,
        });
        expect(target.kind).toBe("app-shared");
        const { routingParams } = await resolveAuthorizedMediaRouting({
            user,
            action: target.write ? "upload" : "read",
            routingInput: {
                workspaceId: target.workspaceId,
                fileScope: "workspace-shared-legacy",
            },
        });
        expect(routingParams.contextId).toBe("style-guide-check");
    });

    it("restricts style-guide-check write actions to admins", async () => {
        await expect(
            resolveAuthorizedMediaRouting({
                user,
                action: "write",
                routingInput: {
                    workspaceId: "style-guide-check",
                    fileScope: "workspace-shared-legacy",
                },
            }),
        ).rejects.toMatchObject({
            status: 403,
            message: "Not authorized to access files in this context",
        });

        const adminResult = await resolveAuthorizedMediaRouting({
            user: { ...user, role: "admin" },
            action: "write",
            routingInput: {
                workspaceId: "style-guide-check",
                fileScope: "workspace-shared-legacy",
            },
        });
        expect(adminResult.routingParams.contextId).toBe("style-guide-check");
    });

    it("rejects attempts to route through another user's context", async () => {
        await expect(
            resolveAuthorizedMediaRouting({
                user,
                routingInput: {
                    userId: "other-user-context",
                    fileScope: "global",
                },
            }),
        ).rejects.toMatchObject({
            status: 403,
            message: "Not authorized to access files in this context",
        });
    });
});
