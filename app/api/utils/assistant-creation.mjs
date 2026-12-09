import { colleagueRequest } from "./colleagues.js";
import { discoverAssistants } from "./assistant-discovery.mjs";
import { reserveAssistantCreation } from "./assistant-coordination.mjs";
import { reserveAssistantCreationRate } from "./assistant-creation-rate.mjs";

export async function createAssistant(user, args, { entity, binding } = {}) {
    for (const [key, max] of Object.entries({
        name: 80,
        description: 500,
        instructions: 12000,
        requestKey: 160,
        roleQuery: 120,
        reason: 1000,
    })) {
        if (
            typeof args[key] !== "string" ||
            !args[key].trim() ||
            args[key].length > max
        )
            throw Object.assign(
                new Error(`Provide ${key} (at most ${max} characters)`),
                { status: 400 },
            );
    }
    if (
        !Array.isArray(args.reviewedAssistantIds) ||
        args.reviewedAssistantIds.length > 100 ||
        args.reviewedAssistantIds.some(
            (id) => typeof id !== "string" || id.length > 256,
        )
    )
        throw Object.assign(
            new Error("Provide the assistant IDs considered for this role"),
            { status: 400 },
        );
    const visibility = args.visibility ?? "private";
    if (!["private", "public"].includes(visibility))
        throw Object.assign(new Error("Invalid visibility"), { status: 400 });
    const page = await discoverAssistants(user, {
        query: args.roleQuery,
        broaderQuery: args.broaderQuery,
    });
    if (!["owner_request", "recurring_gap"].includes(args.creationBasis)) {
        return {
            ...page,
            success: false,
            needsRecruitment: true,
            next: "Use RecruitAssistant with a capable existing expert and put the specific inputs, output and checks in MessageAssistants. If these candidates do not fit, search a broader capability or have a capable team member do the work. A one-off assignment does not require a saved specialist.",
        };
    }
    const unreviewed = page.assistants.filter(
        (a) => !args.reviewedAssistantIds.includes(a.id),
    );
    if (unreviewed.length)
        return {
            success: false,
            needsReview: true,
            assistants: unreviewed,
            nextOffset: page.nextOffset,
            ...(page.matchedQuery ? { matchedQuery: page.matchedQuery } : {}),
            next: "Consider these current matches before creating another specialist. Recruit an existing assistant when it fits. If a saved role is still warranted, retry with the reviewed IDs and explain the reusable capability gap.",
        };
    await reserveAssistantCreation({
        user,
        entity,
        binding,
        requestKey: args.requestKey,
    });
    await reserveAssistantCreationRate(user._id, args.requestKey);
    const assistant = await colleagueRequest("manage", {
        userId: user.contextId,
        action: "create",
        settings: JSON.stringify({
            name: args.name,
            description: args.description,
            instructions: args.instructions,
            visibility,
            creationKey: `specialist:${args.requestKey}`,
            creationBasis: args.creationBasis,
        }),
    });
    return {
        success: true,
        assistantId: assistant.id,
        assistant,
        url: `/assistants?entity=${encodeURIComponent(assistant.id)}`,
        next: "This reusable assistant is saved. Equip it with ManageAssistantMaterials, recruit it for the role, then assign work with MessageAssistants. Reuse this ID in future teams when it fits.",
    };
}
