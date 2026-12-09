import { setTimeout as delay } from "node:timers/promises";

const WEBHOOK_TIMEOUT_MS = 10_000;

export function escapeCardText(value, maxLength = 2500) {
    const text = String(value ?? "").trim();
    const truncated =
        text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    return truncated
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;")
        .replaceAll("\n", "<br>");
}

export function notificationEnvironment() {
    return (
        process.env.GOOGLE_CHAT_NOTIFICATION_ENV ||
        process.env.WEBSITE_SLOT_NAME ||
        process.env.CONTAINER_APP_NAME ||
        "local"
    );
}

export function httpUrl(value) {
    try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) &&
            !url.username &&
            !url.password
            ? url.href
            : null;
    } catch {
        return null;
    }
}

export function googleChatErrorSummary(error) {
    // Never log the request URL, response body or transport error message: each
    // can contain the webhook credential or submitted feedback.
    return {
        name: "GoogleChatNotificationError",
        status: Number.isInteger(error?.status) ? error.status : null,
    };
}

export async function sendGoogleChatMessage(webhookUrl, payload, fallbackText) {
    if (!webhookUrl) return false;
    const url = new URL(webhookUrl.trim());
    if (
        url.protocol !== "https:" ||
        url.hostname !== "chat.googleapis.com" ||
        url.port ||
        url.username ||
        url.password ||
        !/^\/v1\/spaces\/[^/]+\/messages$/.test(url.pathname) ||
        !url.searchParams.get("key") ||
        !url.searchParams.get("token")
    ) {
        throw new Error("Invalid Google Chat webhook configuration");
    }
    // One deadline bounds the entire delivery, including retries and fallback.
    const signal = AbortSignal.timeout(WEBHOOK_TIMEOUT_MS);
    const post = async (body) => {
        const serializedBody = JSON.stringify(body);
        for (let attempt = 1; ; attempt += 1) {
            // Incoming webhooks reject requestId. After a lost response, a
            // second POST could duplicate a message Google already accepted.
            const response = await fetch(url.href, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: serializedBody,
                redirect: "error",
                signal,
            });
            await response.body?.cancel().catch(() => {});
            if (response.ok) return true;

            const error = Object.assign(
                new Error("Google Chat rejected the notification"),
                { status: response.status },
            );
            if (response.status !== 429 || signal.aborted || attempt === 3)
                throw error;

            let waitMs = 500 * 2 ** (attempt - 1);
            const retryAfter = response.headers?.get("retry-after");
            if (retryAfter) {
                const seconds = Number(retryAfter);
                const requestedMs = Number.isFinite(seconds)
                    ? seconds * 1000
                    : Date.parse(retryAfter) - Date.now();
                if (requestedMs > 2000) throw error;
                if (Number.isFinite(requestedMs))
                    waitMs = Math.max(waitMs, requestedMs);
            }
            await delay(waitMs, undefined, { signal });
        }
    };
    try {
        return await post(payload);
    } catch (error) {
        // A definite invalid-card response can safely fall back to plain text.
        if (error.status === 400 && fallbackText)
            return post({ text: fallbackText });
        throw error;
    }
}
