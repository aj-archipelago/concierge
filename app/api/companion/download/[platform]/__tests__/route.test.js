/** @jest-environment node */
import { GET } from "../route";
import { getCurrentUser } from "../../../../utils/auth.js";
import { getConnectorConfiguration } from "../../../../utils/connector-configuration.mjs";
jest.mock("../../../../utils/auth.js", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../../../utils/connector-configuration.mjs", () => ({
    getConnectorConfiguration: jest.fn(),
}));
const download = (platform) =>
    GET(null, { params: Promise.resolve({ platform }) });
beforeEach(() => {
    getCurrentUser.mockResolvedValue({ _id: "user", userId: "signed-in" });
    getConnectorConfiguration.mockResolvedValue({
        values: {
            downloadMac:
                "https://downloads.example/companion.dmg?signature=private",
        },
    });
});
it("requires a real authenticated account before revealing a signed installer URL", async () => {
    getCurrentUser.mockResolvedValue({ userId: "anonymous" });
    const result = await download("mac");
    expect(result.status).toBe(401);
    expect(result.headers.get("location")).toBeNull();
});
it("redirects authenticated downloads without caching or sending referrer data", async () => {
    const result = await download("mac");
    expect(result.status).toBe(307);
    expect(result.headers.get("location")).toBe(
        "https://downloads.example/companion.dmg?signature=private",
    );
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("referrer-policy")).toBe("no-referrer");
});
it("rejects unknown platforms and unpublished or unsafe installer links", async () => {
    expect((await download("linux")).status).toBe(404);
    expect((await download("windows")).status).toBe(404);
    getConnectorConfiguration.mockResolvedValue({
        values: { downloadMac: "javascript:alert(1)" },
    });
    expect((await download("mac")).status).toBe(404);
});
