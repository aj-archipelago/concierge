/**
 * @jest-environment node
 */

jest.mock("mongoose", () => ({
    connection: {
        readyState: 1,
    },
}));

jest.mock("../utils/auth.js", () => ({ getCurrentUser: jest.fn() }));

jest.mock("../../../src/graphql", () => ({
    getClient: jest.fn(),
    SYS_ENTITY_UPDATE: "SYS_ENTITY_UPDATE",
    SYS_MODEL_METADATA: "SYS_MODEL_METADATA",
}));

const { POST } = require("../options/route");
const { getCurrentUser } = require("../utils/auth.js");
const { getClient } = require("../../../src/graphql");

describe("options route personal entity sync", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("syncs aiName through SYS_ENTITY_UPDATE on the user's personal entity", async () => {
        const save = jest.fn().mockResolvedValue(undefined);
        getCurrentUser.mockResolvedValue({
            userId: "user-1",
            contextId: "context-1",
            aiName: "Old Name",
            personalEntityId: "personal-context-1",
            save,
        });

        const query = jest.fn().mockResolvedValue({
            data: {
                sys_entity_update: {
                    result: JSON.stringify({
                        success: true,
                        name: "Assistant",
                    }),
                },
            },
        });
        getClient.mockReturnValue({ query });

        const response = await POST({
            json: async () => ({
                userId: "user-1",
                aiName: "Assistant",
            }),
        });

        expect(query).toHaveBeenCalledWith({
            query: "SYS_ENTITY_UPDATE",
            variables: {
                entityId: "personal-context-1",
                contextId: "context-1",
                name: "Assistant",
            },
            fetchPolicy: "network-only",
        });
        expect(save).toHaveBeenCalledTimes(1);
        expect(response).toBeInstanceOf(Response);
    });
    it.each([
        ["max", ["none", "low", "high", "xhigh", "max"], "max"],
        ["xhigh", ["low", "medium", "high"], "high"],
        ["ultra", ["low", "ultra"], "ultra"],
    ])(
        "saves and syncs the effective model level %s",
        async (requested, levels, expected) => {
            const user = {
                userId: "user-1",
                contextId: "context-1",
                personalEntityId: "personal-context-1",
                agentModel: "model",
                save: jest.fn(),
            };
            getCurrentUser.mockResolvedValue(user);
            const query = jest
                .fn()
                .mockResolvedValueOnce({
                    data: {
                        sys_model_metadata: {
                            result: JSON.stringify({
                                models: [
                                    {
                                        modelId: "model",
                                        category: "chat",
                                        supportedReasoningEfforts: levels,
                                    },
                                ],
                            }),
                        },
                    },
                })
                .mockResolvedValueOnce({
                    data: {
                        sys_entity_update: {
                            result: JSON.stringify({
                                success: true,
                                reasoningEffort: expected,
                            }),
                        },
                    },
                });
            getClient.mockReturnValue({ query });
            const response = await POST({
                json: async () => ({
                    userId: "user-1",
                    reasoningEffort: requested,
                }),
            });
            expect(response.status).toBe(200);
            expect(user.reasoningEffort).toBe(expected);
            expect(query.mock.calls[1][0].variables.reasoningEffort).toBe(
                expected,
            );
            expect(user.save).toHaveBeenCalledTimes(1);
        },
    );
    it("can clear effort when switching to a model without adjustable thinking", async () => {
        const user = {
            userId: "user-1",
            reasoningEffort: "max",
            save: jest.fn(),
        };
        getCurrentUser.mockResolvedValue(user);
        const response = await POST({
            json: async () => ({
                userId: "user-1",
                agentModel: "no-thinking",
                reasoningEffort: null,
            }),
        });
        expect(response.status).toBe(200);
        expect(user.reasoningEffort).toBeNull();
        expect(user.save).toHaveBeenCalledTimes(1);
    });
});

it("rejects unauthenticated and cross-account options without writing", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await POST({ json: async () => ({}) })).status).toBe(401);
    const user = {
        userId: "alice",
        contextId: "alice-context",
        save: jest.fn(),
    };
    getCurrentUser.mockResolvedValue(user);
    for (const body of [{ userId: "bob" }, { contextId: "bob-context" }]) {
        expect((await POST({ json: async () => body })).status).toBe(403);
    }
    expect(user.save).not.toHaveBeenCalled();
});
