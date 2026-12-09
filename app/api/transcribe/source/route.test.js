/** @jest-environment node */
import { POST } from "./route.js";
import { getCurrentUser } from "../../utils/auth.js";
import { probePublicMediaUrl } from "../../utils/publicMediaUrlValidation.js";

jest.mock("../../utils/auth.js", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../utils/publicMediaUrlValidation.js", () => ({
    probePublicMediaUrl: jest.fn(),
}));
beforeEach(() => {
    jest.clearAllMocks();
    getCurrentUser.mockResolvedValue({ id: "test" });
});
const request = (body) =>
    new Request("https://concierge.test/api/transcribe/source", {
        method: "POST",
        body: JSON.stringify(body),
    });
test("requires authentication before probing", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect(
        (await POST(request({ url: "https://short.example/test" }))).status,
    ).toBe(401);
    expect(probePublicMediaUrl).not.toHaveBeenCalled();
});
test("returns the signed media URL without caching", async () => {
    const source = {
        url: "https://storage.googleapis.com/a.mp4?signature=private",
        contentType: "video/mp4",
    };
    probePublicMediaUrl.mockResolvedValue({ ok: true, ...source });
    const response = await POST(request({ url: "https://short.example/test" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(source);
});
test("does not expose upstream errors or signed URLs", async () => {
    probePublicMediaUrl.mockResolvedValue({
        ok: false,
        error: "private details",
    });
    const response = await POST(request({ url: "https://short.example/test" }));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
        error: "MEDIA_SOURCE_UNAVAILABLE",
    });
});
test("rejects invalid JSON", async () => {
    const response = await POST(
        new Request("https://concierge.test", { method: "POST", body: "{" }),
    );
    expect(response.status).toBe(400);
    expect(probePublicMediaUrl).not.toHaveBeenCalled();
});
