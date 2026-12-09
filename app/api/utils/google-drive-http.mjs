export function googleConnectorErrorResponse(error) {
    return Response.json(
        { error: error.code || "google_temporarily_unavailable" },
        {
            status: error.status || 503,
            headers: { "Cache-Control": "no-store" },
        },
    );
}
