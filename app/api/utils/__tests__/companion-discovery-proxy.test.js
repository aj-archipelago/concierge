/** @jest-environment node */
import { proxy } from "../../../../proxy.js";
import { isRequestAuthorized } from "../requestAuthorization";

jest.mock("../requestAuthorization", () => ({
    isRequestAuthorized: jest.fn(),
}));

beforeEach(() => {
    isRequestAuthorized.mockReset().mockReturnValue(false);
});

it("allows native discovery before the user signs in", () => {
    expect(
        proxy({
            method: "GET",
            nextUrl: { pathname: "/api/companion/config" },
        }),
    ).toBeUndefined();
    expect(isRequestAuthorized).not.toHaveBeenCalled();
});

it.each([
    ["POST", "/api/companion/config"],
    ["GET", "/api/companion/config/private"],
    ["GET", "/api/companion/configuration"],
    ["GET", "/api/companion/download/mac"],
    ["GET", "/api/companion/download/windows"],
    ["GET", "/api/users/me/computers"],
    ["POST", "/api/users/me/computers"],
    ["POST", "/api/users/me/computers/connect"],
])("keeps %s %s authenticated", (method, pathname) => {
    expect(proxy({ method, nextUrl: { pathname } }).status).toBe(401);
    expect(isRequestAuthorized).toHaveBeenCalledTimes(1);
});

it("preserves authorized access to protected routes", () => {
    isRequestAuthorized.mockReturnValue(true);
    expect(
        proxy({
            method: "GET",
            nextUrl: { pathname: "/api/users/me/computers" },
        }),
    ).toBeUndefined();
});
