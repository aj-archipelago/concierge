const WINDOW_PINNED_CHAT_STORAGE_KEY = "concierge-window-chat-id";
export const WINDOW_PINNED_CHAT_EVENT = "concierge:window-chat-pin-changed";

const VALID_CHAT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const INVALID_CHAT_IDS = new Set(["undefined", "null", "new"]);

export function normalizeWindowChatId(chatId) {
    if (chatId == null) return null;
    const normalized = String(chatId).trim();
    if (
        !normalized ||
        INVALID_CHAT_IDS.has(normalized) ||
        !VALID_CHAT_ID_PATTERN.test(normalized)
    ) {
        return null;
    }
    return normalized;
}

function getSafeSessionStorage() {
    if (typeof window === "undefined") return null;
    try {
        return window.sessionStorage || null;
    } catch {
        return null;
    }
}

function notifyWindowPinnedChatChange(chatId) {
    if (typeof window === "undefined") return;
    try {
        window.dispatchEvent(
            new CustomEvent(WINDOW_PINNED_CHAT_EVENT, {
                detail: { chatId: chatId || null },
            }),
        );
    } catch {
        // Best-effort same-window notification.
    }
}

export function readWindowPinnedChatId() {
    const storage = getSafeSessionStorage();
    if (!storage) return null;
    try {
        return normalizeWindowChatId(
            storage.getItem(WINDOW_PINNED_CHAT_STORAGE_KEY),
        );
    } catch {
        return null;
    }
}

export function writeWindowPinnedChatId(chatId) {
    const normalized = normalizeWindowChatId(chatId);
    const storage = getSafeSessionStorage();
    if (!storage) return normalized;

    try {
        const current = normalizeWindowChatId(
            storage.getItem(WINDOW_PINNED_CHAT_STORAGE_KEY),
        );
        if (current === normalized) {
            return normalized;
        }
        if (normalized) {
            storage.setItem(WINDOW_PINNED_CHAT_STORAGE_KEY, normalized);
        } else {
            storage.removeItem(WINDOW_PINNED_CHAT_STORAGE_KEY);
        }
        notifyWindowPinnedChatChange(normalized);
    } catch {
        // Ignore storage failures; in-memory state still isolates this window.
    }
    return normalized;
}

export function clearWindowPinnedChatId(expectedChatId = null) {
    const storage = getSafeSessionStorage();
    if (!storage) return;

    try {
        const current = normalizeWindowChatId(
            storage.getItem(WINDOW_PINNED_CHAT_STORAGE_KEY),
        );
        const expected =
            expectedChatId == null
                ? null
                : normalizeWindowChatId(expectedChatId);
        if (expected && current !== expected) {
            return;
        }
        if (current !== null) {
            storage.removeItem(WINDOW_PINNED_CHAT_STORAGE_KEY);
            notifyWindowPinnedChatChange(null);
        }
    } catch {
        // Ignore storage failures.
    }
}
