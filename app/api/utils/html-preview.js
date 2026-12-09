// Standalone generated documents run in an opaque origin, including on refresh.
export function htmlPreviewHeaders() {
    return {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
            "sandbox allow-scripts allow-forms allow-popups allow-downloads; object-src 'none'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    };
}
