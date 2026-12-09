import { isRequestAuthorized } from "./app/api/utils/requestAuthorization";

export const config = {
    matcher:
        "/((?!graphql(?:/|$)|media-helper(?:/|$)|api/agent-tools(?:/|$)).*)",
};

export function proxy(request) {
    // Native Companion discovery precedes sign-in. This exact GET returns only
    // safe service metadata and authenticated, relative installer paths.
    if (
        request.method === "GET" &&
        request.nextUrl.pathname === "/api/companion/config"
    ) {
        return;
    }
    if (!isRequestAuthorized(request)) {
        return Response.json(
            { success: false, message: "Unauthorized" },
            { status: 401 },
        );
    }
}
