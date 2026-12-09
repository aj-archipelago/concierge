/** @jest-environment node */
import { GET, PATCH } from "../route";
import { requireColleague } from "../../../../../utils/colleagues";
import { readCompanionPolicy } from "../../../../../utils/companion";

jest.mock("../../../../../utils/auth", () => ({
    getCurrentUser: async () => ({ _id: "alice" }),
}));
jest.mock("../../../../../utils/colleagues", () => ({
    requireColleague: jest.fn(),
}));
jest.mock("../../../../../utils/companion", () => ({
    ...jest.requireActual("../../../../../utils/companion"),
    readCompanionPolicy: jest.fn(),
}));
jest.mock("../../../../../utils/connector-store.mjs", () => ({
    withConnectorConnection: (user, provider, action) =>
        action({ settings: { approvedAssistants: { archived: "allow" } } }),
    saveConnection: async () => {},
}));

it("reports policy outages and lets the owner reset an inaccessible assistant", async () => {
    readCompanionPolicy.mockRejectedValue(new Error("offline"));
    expect((await GET()).status).toBe(503);
    const patch = (access) =>
        PATCH(
            new Request("https://local.test/api/users/me/computers/policy", {
                method: "PATCH",
                headers: { Origin: "https://local.test" },
                body: JSON.stringify({ entityId: "archived", access }),
            }),
        );
    requireColleague.mockRejectedValue(
        Object.assign(new Error("Archived"), { status: 404 }),
    );
    const reset = await patch("default");
    expect(reset.status).toBe(200);
    expect((await reset.json()).policy.approvedAssistants).toEqual({});
    expect(requireColleague).not.toHaveBeenCalled();
    expect((await patch("allow")).status).toBe(404);
});
