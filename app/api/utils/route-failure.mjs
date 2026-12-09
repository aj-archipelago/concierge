import { randomUUID } from "node:crypto";
import { isCosmosRateLimitError } from "./db-retry.mjs";

// Correlate a failed response without recording cookies, query strings or document contents.
export function recordRouteFailure(response, request, route, error) {
    if (!(response?.status >= 500)) return response;
    const inbound = request?.headers?.get?.("x-arr-log-id");
    const requestId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
        inbound || "",
    )
        ? inbound
        : randomUUID();
    const code = error?.code;
    const type = error?.name;
    console.error(
        JSON.stringify({
            event: "web_route_failed",
            route,
            requestId,
            status: response.status,
            errorType:
                typeof type === "string" && /^[A-Za-z]{1,50}Error$/.test(type)
                    ? type
                    : "Error",
            code:
                Number.isInteger(code) ||
                (typeof code === "string" && /^[A-Z_]{2,32}$/.test(code))
                    ? code
                    : undefined,
            cause: isCosmosRateLimitError(error)
                ? "cosmos_rate_limit"
                : /unsupported projection option/i.test(error?.message || "")
                  ? "unsupported_projection"
                  : undefined,
        }),
    );
    response.headers.set("X-Request-Id", requestId);
    return response;
}
