import { searchColleagues } from "./colleagues.js";

export async function discoverAssistants(user, args = {}) {
    const options = {
        query: args.query,
        offset: args.offset,
        access: args.access === "mine" ? "mine" : undefined,
        sort: args.sort === "newest" ? "createdAt" : "name",
        descending: args.sort === "newest",
        status: "active",
        limit: 12,
        summary: true,
    };
    let result = await searchColleagues(user, options);
    const broader =
        typeof args.broaderQuery === "string"
            ? args.broaderQuery.trim().slice(0, 120)
            : "";
    const query = typeof args.query === "string" ? args.query.trim() : "";
    let matchedQuery = query;
    if (
        !result.colleagues.length &&
        !Number(args.offset) &&
        query &&
        broader &&
        broader.toLowerCase() !== query.toLowerCase()
    ) {
        result = await searchColleagues(user, { ...options, query: broader });
        matchedQuery = broader;
    }
    const { colleagues, ...page } = result;
    return {
        ...(matchedQuery !== query ? { matchedQuery } : {}),
        ...page,
        assistants: colleagues.map(
            ({ id, name, description, kind, isOwner, createdAt }) => ({
                id,
                name,
                description,
                kind,
                isOwner,
                createdAt,
            }),
        ),
        next: "Compare each required role with current descriptions, including the user's own specialists. Search for the underlying expertise. A related expert or capable generalist can take the assignment with a specific brief. Use the exact ID in RecruitAssistant, then give MessageAssistants the inputs, deliverable and acceptance checks. For another page use matchedQuery when present, otherwise the original query, with the same access and sort.",
    };
}
