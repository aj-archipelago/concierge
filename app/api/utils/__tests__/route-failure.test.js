/** @jest-environment node */
import { recordRouteFailure } from "../route-failure.mjs";

it("correlates a server error without logging headers, query strings or exception text", () => {
    const id = "abcdef01-abcd-4abc-aabc-123456789012";
    const request = new Request("https://example.test/path?token=private", {
        headers: { "x-arr-log-id": id },
    });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
        const response = Response.json({ error: "original" }, { status: 500 });
        expect(
            recordRouteFailure(
                response,
                request,
                "/api/inbox",
                new Error("Unsupported projection option: task private"),
            ),
        ).toBe(response);
        expect(response.headers.get("X-Request-Id")).toBe(id);
        expect(JSON.parse(spy.mock.calls[0][0])).toEqual({
            event: "web_route_failed",
            route: "/api/inbox",
            requestId: id,
            status: 500,
            errorType: "Error",
            cause: "unsupported_projection",
        });
        const ignored = Response.json({}, { status: 404 });
        expect(recordRouteFailure(ignored, request, "/api/inbox", {})).toBe(
            ignored,
        );
        expect(spy).toHaveBeenCalledTimes(1);
    } finally {
        spy.mockRestore();
    }
});
