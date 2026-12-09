/** @jest-environment node */
import { createAssistant } from "../assistant-creation.mjs";
import { discoverAssistants } from "../assistant-discovery.mjs";
import { colleagueRequest } from "../colleagues.js";
import { reserveAssistantCreation } from "../assistant-coordination.mjs";
import { reserveAssistantCreationRate } from "../assistant-creation-rate.mjs";
jest.mock("../assistant-coordination.mjs", () => ({
    reserveAssistantCreation: jest.fn(),
}));
jest.mock("../assistant-creation-rate.mjs", () => ({
    reserveAssistantCreationRate: jest.fn(),
}));
jest.mock("../assistant-discovery.mjs", () => ({
    discoverAssistants: jest.fn(),
}));
jest.mock("../colleagues.js", () => ({ colleagueRequest: jest.fn() }));
const user = { contextId: "bound-owner" };
const args = {
    name: "Privacy",
    description: "Reviews privacy",
    instructions: "Review policies",
    requestKey: "privacy-1",
    roleQuery: "privacy",
    creationBasis: "recurring_gap",
    reviewedAssistantIds: [],
    reason: "No privacy specialist available",
};
beforeEach(() => {
    jest.clearAllMocks();
    reserveAssistantCreation.mockResolvedValue(undefined);
    reserveAssistantCreationRate.mockResolvedValue(undefined);
    discoverAssistants.mockResolvedValue({ assistants: [] });
    colleagueRequest.mockResolvedValue({
        id: "privacy",
        visibility: "private",
    });
});

it.each([reserveAssistantCreation, reserveAssistantCreationRate])(
    "does not create anything when a shared budget rejects the request",
    async (reserve) => {
        reserve.mockRejectedValueOnce(
            Object.assign(new Error("Limit reached"), { status: 429 }),
        );
        await expect(createAssistant(user, args)).rejects.toMatchObject({
            status: 429,
        });
        expect(colleagueRequest).not.toHaveBeenCalled();
    },
);
it("requires current candidates to be considered before creation", async () => {
    discoverAssistants.mockResolvedValue({
        assistants: [
            { id: "new-specialist", description: "Privacy specialist" },
        ],
    });
    expect((await createAssistant(user, args)).needsReview).toBe(true);
    expect(colleagueRequest).not.toHaveBeenCalled();
    expect(
        (
            await createAssistant(user, {
                ...args,
                reviewedAssistantIds: ["new-specialist"],
            })
        ).success,
    ).toBe(true);
});
it.each([undefined, "current_assignment", "unknown"])(
    "returns an existing expert for a one-off or unclassified creation (%s), even after review",
    async (creationBasis) => {
        const verifier = {
            id: "verifier",
            description: "Checks claims and sources",
        };
        discoverAssistants.mockResolvedValue({
            assistants: [verifier],
            matchedQuery: "verification",
        });
        const result = await createAssistant(user, {
            ...args,
            name: "Newswire dashboard claim verifier",
            roleQuery: "newswire verification",
            broaderQuery: "verification",
            creationBasis,
            reviewedAssistantIds: [verifier.id],
        });
        expect(result).toMatchObject({
            success: false,
            needsRecruitment: true,
            assistants: [verifier],
            matchedQuery: "verification",
        });
        expect(discoverAssistants).toHaveBeenCalledWith(user, {
            query: "newswire verification",
            broaderQuery: "verification",
        });
        expect(reserveAssistantCreation).not.toHaveBeenCalled();
        expect(reserveAssistantCreationRate).not.toHaveBeenCalled();
        expect(colleagueRequest).not.toHaveBeenCalled();
    },
);
it("keeps an empty one-off search from creating an assistant", async () => {
    const result = await createAssistant(user, {
        ...args,
        creationBasis: "current_assignment",
    });
    expect(result).toMatchObject({ needsRecruitment: true, assistants: [] });
    expect(colleagueRequest).not.toHaveBeenCalled();
});
it("honors an explicit request for a reusable role", async () => {
    const result = await createAssistant(user, {
        ...args,
        creationBasis: "owner_request",
    });
    expect(result.success).toBe(true);
    expect(
        JSON.parse(colleagueRequest.mock.calls[0][1].settings).creationBasis,
    ).toBe("owner_request");
});
it.each([undefined, "private", "public"])(
    "creates with visibility %s and a stable user-scoped creation key",
    async (visibility) => {
        const created = await createAssistant(user, {
            ...args,
            visibility,
            userId: "forged",
            tools: ["unsafe"],
        });
        expect(created.url).toBe("/assistants?entity=privacy");
        const request = colleagueRequest.mock.calls[0][1];
        expect(request.userId).toBe(user.contextId);
        expect(JSON.parse(request.settings)).toEqual({
            name: args.name,
            description: args.description,
            instructions: args.instructions,
            creationKey: "specialist:privacy-1",
            creationBasis: "recurring_gap",
            visibility: visibility || "private",
        });
    },
);
it.each([
    { roleQuery: "" },
    { reason: "" },
    { requestKey: "" },
    { reviewedAssistantIds: null },
    { visibility: "tenant" },
])("rejects incomplete or ambiguous creation %j", async (invalid) => {
    await expect(
        createAssistant(user, { ...args, ...invalid }),
    ).rejects.toMatchObject({ status: 400 });
    expect(colleagueRequest).not.toHaveBeenCalled();
});
