/** @jest-environment node */
import User from "./user.mjs";

it.each(["xhigh", "max", "ultra"])(
    "user storage preserves configured level %s without a fixed enum",
    (effort) => {
        const user = new User({ reasoningEffort: effort });
        expect(user.validateSync()?.errors?.reasoningEffort).toBeUndefined();
        expect(user.reasoningEffort).toBe(effort);
    },
);
it("rejects malformed stored effort", () => {
    const user = new User({ reasoningEffort: "not a level" });
    expect(user.validateSync().errors.reasoningEffort).toBeDefined();
});
