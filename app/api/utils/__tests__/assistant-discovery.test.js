/** @jest-environment node */
import { discoverAssistants } from "../assistant-discovery.mjs";
import { searchColleagues } from "../colleagues.js";

jest.mock("../colleagues.js", () => ({ searchColleagues: jest.fn() }));
const user = { contextId: "owner" };
const assistant = {
    id: "verifier",
    name: "Source verifier",
    kind: "colleague",
    description: "Checks claims and sources",
};
beforeEach(() => searchColleagues.mockReset());
it("returns a related expert from the same accessible directory on an empty first page", async () => {
    searchColleagues
        .mockResolvedValueOnce({ colleagues: [] })
        .mockResolvedValueOnce({ colleagues: [assistant], nextOffset: 12 });
    const result = await discoverAssistants(user, {
        query: "newswire verification",
        broaderQuery: "verification",
        access: "mine",
    });
    expect(result).toMatchObject({
        assistants: [assistant],
        matchedQuery: "verification",
        nextOffset: 12,
    });
    const options = searchColleagues.mock.calls[0][1];
    expect(options).toMatchObject({ status: "active", access: "mine" });
    expect(searchColleagues).toHaveBeenNthCalledWith(2, user, {
        ...options,
        query: "verification",
    });
});
it.each([
    [{ query: "verification", broaderQuery: "research" }, [assistant]],
    [{ query: "verification", broaderQuery: "research", offset: 12 }, []],
    [{ query: "verification", broaderQuery: "  Verification " }, []],
    [{ query: "verification" }, []],
])(
    "preserves direct matches and pagination in a single lookup",
    async (args, colleagues) => {
        searchColleagues.mockResolvedValueOnce({ colleagues });
        const result = await discoverAssistants(user, args);
        expect(result.assistants).toHaveLength(colleagues.length);
        expect(result.matchedQuery).toBeUndefined();
        expect(searchColleagues).toHaveBeenCalledTimes(1);
    },
);
