import * as amplitude from "@amplitude/analytics-browser";

const VALID_EXPERIENCES = new Set(["studio", "classic"]);
const VALID_SOURCES = new Set(["query", "persisted", "default"]);

function setAmplitudeExperienceProperty(experience) {
    if (!VALID_EXPERIENCES.has(experience)) return;
    try {
        if (typeof amplitude.Identify === "function") {
            const identifyEvent = new amplitude.Identify();
            identifyEvent.set("transcribe_experience", experience);
            amplitude.identify?.(identifyEvent);
        }
    } catch {
        /* Analytics must never block work. */
    }
}

/**
 * Tracks when a user lands on the transcription page in either Classic or Studio,
 * and tags their Amplitude user profile with `transcribe_experience`.
 */
export function trackTranscribeExperienceViewed({
    experience,
    source = "default",
} = {}) {
    if (!VALID_EXPERIENCES.has(experience)) return;
    const safeSource = VALID_SOURCES.has(source) ? source : "default";
    try {
        setAmplitudeExperienceProperty(experience);
        amplitude.track?.("Transcribe Experience Viewed", {
            experience,
            source: safeSource,
        });
    } catch {
        /* Analytics must never block work. */
    }
}

/**
 * Tracks explicit user opt-in to Transcribe Studio or opt-out back to Classic.
 */
export function trackTranscribeExperienceSwitched({
    fromExperience,
    toExperience,
} = {}) {
    if (
        !VALID_EXPERIENCES.has(fromExperience) ||
        !VALID_EXPERIENCES.has(toExperience) ||
        fromExperience === toExperience
    ) {
        return;
    }
    try {
        setAmplitudeExperienceProperty(toExperience);
        amplitude.track?.("Transcribe Experience Switched", {
            from_experience: fromExperience,
            to_experience: toExperience,
            action: toExperience === "studio" ? "opt_in" : "opt_out",
        });
    } catch {
        /* Analytics must never block work. */
    }
}
