/** @jest-environment node */
import { createColleagueReader } from "../colleague-read-scope.mjs";
import { requireColleague } from "../colleagues.js";
jest.mock("../colleagues.js", () => ({ requireColleague: jest.fn() }));
beforeEach(() => jest.clearAllMocks());

test("coalesces authorization within one request and refreshes on the next request or user", async () => {
    const user = { contextId: "alice" };
    requireColleague.mockResolvedValueOnce({ id: "a", model: "old" });
    const read = createColleagueReader(user);
    const [a, b] = await Promise.all([read("a"), read("a")]);
    expect(a).toBe(b);
    expect(requireColleague).toHaveBeenCalledTimes(1);
    requireColleague.mockRejectedValueOnce(
        Object.assign(new Error("Revoked"), { status: 403 }),
    );
    await expect(createColleagueReader(user)("a")).rejects.toMatchObject({
        status: 403,
    });
    requireColleague.mockResolvedValueOnce({ id: "a", model: "new" });
    await expect(
        createColleagueReader({ contextId: "bob" })("a"),
    ).resolves.toMatchObject({ model: "new" });
    expect(requireColleague.mock.calls[2][0].contextId).toBe("bob");
});
