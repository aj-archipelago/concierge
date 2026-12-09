import UserState from "../models/user-state.mjs";

const SUPPORTED_LANGUAGES = new Set(["ar", "en"]);

function parsePreferredLanguage(serializedState) {
    if (!serializedState) return null;

    try {
        const userState = JSON.parse(serializedState);
        const language = String(userState?.preferences?.language || "")
            .trim()
            .toLowerCase()
            .split("-")[0];

        return SUPPORTED_LANGUAGES.has(language) ? language : null;
    } catch {
        return null;
    }
}

async function getPreferredLanguage(userId, logger) {
    try {
        const userState = await UserState.findOne({ user: userId });
        return parsePreferredLanguage(userState?.serializedState);
    } catch (error) {
        logger?.log(
            `[Digest] Could not load language preference: ${error.message}`,
            userId,
        );
        return null;
    }
}

export { getPreferredLanguage, parsePreferredLanguage };
