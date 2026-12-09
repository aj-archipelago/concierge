import { build, parse, formatTimestamp } from "@aj-archipelago/subvibe";
import { isAudioUrl } from "../../../utils/mediaUtils";
import { isYoutubeUrl } from "../../../utils/urlUtils";

export const TRANSCRIBE_EXPERIENCE_STORAGE_KEY =
    "concierge:transcribe-experience";

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

export const STUDIO_MAX_DURATION_SECONDS = 3600;

export const TRANSCRIPTION_LANGUAGES = [
    { value: "", label: "Auto-detect language" },
    { value: "ar", label: "Arabic" },
    { value: "en", label: "English" },
    { value: "fr", label: "French" },
    { value: "es", label: "Spanish" },
    { value: "de", label: "German" },
    { value: "tr", label: "Turkish" },
    { value: "ru", label: "Russian" },
    { value: "he", label: "Hebrew" },
    { value: "ur", label: "Urdu" },
    { value: "hi", label: "Hindi" },
    { value: "pa", label: "Punjabi" },
    { value: "it", label: "Italian" },
    { value: "pt", label: "Portuguese" },
    { value: "zh", label: "Chinese" },
    { value: "ja", label: "Japanese" },
    { value: "ko", label: "Korean" },
    { value: "bs", label: "Bosnian" },
    { value: "hr", label: "Croatian" },
    { value: "sr", label: "Serbian" },
];

export const TRANSLATION_LANGUAGES = [
    "Arabic",
    "English (UK)",
    "English (US)",
    "French",
    "Spanish",
    "Turkish",
    "German",
    "Russian",
    "Hebrew",
    "Italian",
    "Portuguese",
    "Chinese",
    "Japanese",
    "Korean",
    "Bosnian",
    "Croatian",
    "Serbian",
    "Roman Urdu",
    "Punjabi",
    "Hindi",
];

export const QUICK_TRANSLATION_LANGUAGES = [
    "Arabic",
    "English (UK)",
    "English (US)",
    "French",
    "Spanish",
    "Turkish",
];

export function readStoredExperience() {
    if (typeof window === "undefined") return null;
    try {
        const value = window.localStorage.getItem(
            TRANSCRIBE_EXPERIENCE_STORAGE_KEY,
        );
        return value === "studio" || value === "classic" ? value : null;
    } catch {
        return null;
    }
}

export function writeStoredExperience(mode) {
    if (typeof window === "undefined") return;
    if (mode !== "studio" && mode !== "classic") return;
    try {
        window.localStorage.setItem(TRANSCRIBE_EXPERIENCE_STORAGE_KEY, mode);
    } catch {
        // Ignore storage quota or private-mode failures.
    }
}

export function formatClockTime(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
        return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatCompactCueTime(ms) {
    const safeSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    return formatClockTime(safeSeconds);
}

export function parseSubtitleCues(text) {
    if (!text || typeof text !== "string") return [];
    try {
        const parsed = parse(text);
        const cues = Array.isArray(parsed?.cues) ? parsed.cues : [];
        return cues.map((cue, index) => {
            const startMs = Math.max(0, Number(cue.startTime) || 0);
            const endMs = Math.max(startMs, Number(cue.endTime) || startMs);
            return {
                index,
                startMs,
                endMs,
                startSeconds: startMs / 1000,
                endSeconds: endMs / 1000,
                rawStart: formatTimestamp(startMs),
                rawEnd: formatTimestamp(endMs),
                startLabel: formatCompactCueTime(startMs),
                endLabel: formatCompactCueTime(endMs),
                text: String(cue.text || "").trim(),
            };
        });
    } catch {
        return [];
    }
}

export function findActiveCueIndex(cues, currentTime) {
    if (!Array.isArray(cues) || cues.length === 0) return -1;
    const t = Number(currentTime);
    if (!Number.isFinite(t) || t < 0) return -1;
    // Direct hit inside cue interval
    for (let i = 0; i < cues.length; i += 1) {
        if (t >= cues[i].startSeconds && t <= cues[i].endSeconds) {
            return i;
        }
    }
    // Otherwise return the most recently started cue before currentTime
    for (let i = cues.length - 1; i >= 0; i -= 1) {
        if (cues[i].startSeconds <= t) {
            return i;
        }
    }
    return -1;
}

export function rebuildVttFromCues(cues) {
    if (!Array.isArray(cues) || cues.length === 0) {
        return "WEBVTT\n\n";
    }
    const blocks = cues.map(
        (cue, idx) =>
            `${idx + 1}\n${cue.rawStart} --> ${cue.rawEnd}\n${cue.text}`,
    );
    return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

/**
 * Strips inline WebVTT/SRT cue markup tags (e.g. `<i>`, `<c.color>`, `<b>`)
 * without regex tag-stripping so malformed or nested angle brackets cannot survive.
 */
export function stripSubtitleMarkup(input, spaceBetweenTags = false) {
    const raw = String(input || "");
    if (!raw.includes("<") && !raw.includes(">")) return raw;
    let out = "";
    let insideTag = false;
    for (let i = 0; i < raw.length; i += 1) {
        const ch = raw[i];
        if (ch === "<") {
            insideTag = true;
            if (spaceBetweenTags) out += " ";
        } else if (ch === ">") {
            insideTag = false;
            if (spaceBetweenTags) out += " ";
        } else if (!insideTag) {
            out += ch;
        }
    }
    return out;
}

/**
 * Validates that a media URL uses an allowed safe scheme (`http:`, `https:`,
 * `blob:`) or is a same-origin relative `/api/...` path before binding to DOM attributes.
 */
export function sanitizeSafeMediaUrl(url) {
    if (!url || typeof url !== "string") return "";
    const trimmed = url.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("/api/") && !trimmed.startsWith("//")) {
        try {
            const baseOrigin = "https://concierge.invalid";
            const parsed = new URL(trimmed, baseOrigin);
            if (
                parsed.origin === baseOrigin &&
                parsed.protocol === "https:" &&
                parsed.pathname.startsWith("/api/")
            ) {
                return parsed.href.slice(baseOrigin.length);
            }
        } catch {
            return "";
        }
        return "";
    }
    try {
        const parsed = new URL(trimmed);
        if (
            parsed.protocol === "https:" ||
            parsed.protocol === "http:" ||
            parsed.protocol === "blob:"
        ) {
            return parsed.href;
        }
    } catch {
        // Invalid URL
    }
    return "";
}

export function extractPlainTextFromTrack(track) {
    const raw = String(track?.text || "").trim();
    if (!raw) return "";
    if (track?.format === "vtt" || track?.format === "srt") {
        const cues = parseSubtitleCues(raw);
        if (cues.length > 0) {
            // Group into readable paragraphs (~4 cues per paragraph or sentence breaks)
            const paragraphs = [];
            let current = [];
            cues.forEach((cue, index) => {
                const clean = stripSubtitleMarkup(cue.text).trim();
                if (!clean) return;
                current.push(clean);
                const endsSentence = /[.!?؟…]$/.test(clean);
                if (
                    (current.length >= 4 && endsSentence) ||
                    current.length >= 6 ||
                    index === cues.length - 1
                ) {
                    paragraphs.push(current.join(" "));
                    current = [];
                }
            });
            if (current.length > 0) {
                paragraphs.push(current.join(" "));
            }
            return paragraphs.join("\n\n");
        }
    }
    return raw;
}

export function buildTimestampedTextFromCues(cues) {
    if (!Array.isArray(cues) || cues.length === 0) return "";
    return cues
        .map(
            (cue) =>
                `[${cue.startLabel}] ${stripSubtitleMarkup(cue.text).trim()}`,
        )
        .join("\n");
}

export function filterCuesByQuery(cues, query) {
    const trimmed = String(query || "")
        .trim()
        .toLowerCase();
    if (!trimmed) return cues;
    return cues.filter((cue) => cue.text.toLowerCase().includes(trimmed));
}

export function countWords(text) {
    const clean = stripSubtitleMarkup(text, true).trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
}

export function isAudioSourceUrl(url) {
    if (!url || typeof url !== "string") return false;
    if (isYoutubeUrl(url)) return false;
    if (isAudioUrl(url)) return true;
    let decoded = url;
    try {
        decoded = decodeURIComponent(url);
    } catch {
        // Keep raw string
    }
    const cleanPath = decoded.split("?")[0].split("#")[0].toLowerCase();
    return /\.(mp3|wav|m4a|ogg|oga|aac|flac|opus|wma|aiff|amr)$/.test(
        cleanPath,
    );
}

export function resolveMediaKind(videoInformation, url = "") {
    if (videoInformation?.mediaKind === "audio") return "audio";
    if (videoInformation?.mediaKind === "video") return "video";
    if (String(videoInformation?.mimeType || "").startsWith("audio/")) {
        return "audio";
    }
    if (
        isAudioSourceUrl(url) ||
        isAudioSourceUrl(videoInformation?.videoUrl) ||
        isAudioSourceUrl(videoInformation?.displayName)
    ) {
        return "audio";
    }
    return "video";
}

export function generateWaveformPeaks(seed = "", count = 64) {
    let hash = 2166136261;
    const str = String(seed || "concierge-audio");
    for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    const peaks = [];
    for (let i = 0; i < count; i += 1) {
        hash ^= hash << 13;
        hash ^= hash >>> 17;
        hash ^= hash << 5;
        const raw = ((hash >>> 0) % 1000) / 1000;
        // Shape with gentle musical phrasing waves so it looks natural & balanced
        const envelope =
            0.55 + 0.45 * Math.sin((i / count) * Math.PI * 3.5 + 0.6);
        const value = Math.max(0.18, Math.min(1, raw * 0.65 + envelope * 0.35));
        peaks.push(Number(value.toFixed(3)));
    }
    return peaks;
}

export function deriveMediaDisplayName(url, fallback = "Untitled media") {
    if (!url || typeof url !== "string") return fallback;
    if (isYoutubeUrl(url)) return "YouTube Video";
    try {
        const parsed = new URL(url);
        const segments = parsed.pathname.split("/").filter(Boolean);
        const last = segments[segments.length - 1];
        if (last) {
            return decodeURIComponent(last);
        }
        return parsed.hostname || fallback;
    } catch {
        return fallback;
    }
}

export function buildDownloadContent(track, targetFormat) {
    const rawText = String(track?.text || "");
    const sourceFormat = track?.format || "";
    const isSubtitleSource = sourceFormat === "vtt" || sourceFormat === "srt";

    if (targetFormat === "timestamped") {
        if (isSubtitleSource) {
            const cues = parseSubtitleCues(rawText);
            return buildTimestampedTextFromCues(cues) || rawText;
        }
        return rawText;
    }

    if (targetFormat === "txt") {
        return isSubtitleSource ? extractPlainTextFromTrack(track) : rawText;
    }

    if (
        (targetFormat === "srt" || targetFormat === "vtt") &&
        isSubtitleSource &&
        sourceFormat !== targetFormat
    ) {
        try {
            return build(parse(rawText).cues, targetFormat);
        } catch {
            return rawText;
        }
    }

    return rawText;
}

export function triggerTextDownload(filename, content) {
    if (
        typeof document === "undefined" ||
        typeof URL?.createObjectURL !== "function"
    ) {
        return;
    }
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(href);
    }, 100);
}

export function getAvailableTranscribeModels(
    serverContext = {},
    isYouTube = false,
) {
    if (isYouTube) {
        return [{ value: "Gemini", label: "Gemini", hint: "YouTube" }];
    }
    const {
        neuralspaceEnabled,
        xaiTranscribeEnabled,
        maiTranscribeEnabled,
        gemini35TranscribeEnabled,
        scribeV2TranscribeEnabled,
    } = serverContext || {};

    const options = [{ value: "Whisper", label: "Whisper" }];
    if (maiTranscribeEnabled) {
        options.unshift(
            { value: "MAI-Transcribe-2", label: "MAI-Transcribe-2" },
            { value: "MAI-Transcribe-1.5", label: "MAI-Transcribe-1.5" },
        );
    }
    if (xaiTranscribeEnabled) {
        options.push(
            { value: "xAI + Gemini", label: "xAI + Gemini" },
            { value: "xAI", label: "xAI" },
        );
    }
    options.push({ value: "Gemini", label: "Gemini" });
    if (gemini35TranscribeEnabled) {
        options.push({
            value: "Gemini 3.5 Transcribe",
            label: "Gemini 3.5 Transcribe",
        });
    }
    if (scribeV2TranscribeEnabled) {
        options.push({ value: "Scribe v2", label: "Scribe v2" });
    }
    if (neuralspaceEnabled) {
        options.push({ value: "NeuralSpace", label: "NeuralSpace" });
    }
    return options;
}

export function buildUniqueTrackName(existingTracks = [], desiredName = "") {
    const safeName = String(desiredName || "").trim() || "Transcript";
    const list = Array.isArray(existingTracks) ? existingTracks : [];
    if (!list.some((track) => track?.name === safeName)) {
        return safeName;
    }
    const baseMatch = safeName.match(/(.*?)(?:\s+\((\d+)\))?$/);
    const base = baseMatch?.[1] || safeName;
    const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`^${escaped}\\s+\\((\\d+)\\)$`);
    const numbers = list
        .map((track) => {
            const match = String(track?.name || "").match(regex);
            return match ? parseInt(match[1], 10) : 0;
        })
        .filter((n) => n > 0);
    const nextNumber = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
    return `${base} (${nextNumber})`;
}

const SHORT_LANGUAGE_NAMES = {
    en: "English",
    ar: "Arabic",
    fr: "French",
    es: "Spanish",
    de: "German",
    tr: "Turkish",
    ur: "Urdu",
    zh: "Chinese",
    ru: "Russian",
    pt: "Portuguese",
    hi: "Hindi",
    fa: "Persian",
    he: "Hebrew",
    id: "Indonesian",
    ja: "Japanese",
    ko: "Korean",
    it: "Italian",
};

function normalizeLanguageLabel(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed || trimmed.toLowerCase() === "auto") return "";
    const lower = trimmed.toLowerCase();
    if (SHORT_LANGUAGE_NAMES[lower]) return SHORT_LANGUAGE_NAMES[lower];
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Generates a clear, human-readable default track name from language, format,
 * model, or translation target instead of generic "Subtitles" / "Subtitles (1)".
 */
export function buildSmartTrackName({
    existingTracks = [],
    responseFormat = "vtt",
    language = "",
    modelOption = "",
    isAlternative = false,
    translationLanguage = "",
} = {}) {
    if (translationLanguage) {
        const target = normalizeLanguageLabel(translationLanguage);
        return buildUniqueTrackName(
            existingTracks,
            target ? `${target} Translation` : "Translation",
        );
    }

    const langLabel = normalizeLanguageLabel(language);
    const fmt = String(responseFormat || "vtt").toLowerCase();
    const formatNoun =
        fmt === "formatted"
            ? "Formatted"
            : fmt === "text" || fmt === ""
              ? "Transcript"
              : "Captions";
    const shortModel = String(modelOption || "")
        .trim()
        .replace(/^MAI-Transcribe-/i, "MAI ");

    let candidate;
    if (isAlternative && shortModel) {
        candidate = langLabel
            ? `${langLabel} · ${shortModel}`
            : `${shortModel} ${formatNoun}`;
    } else if (langLabel) {
        candidate = `${langLabel} ${formatNoun}`;
    } else if (
        existingTracks.length > 0 &&
        shortModel &&
        !existingTracks.some((tr) =>
            String(tr?.name || "").includes(shortModel),
        )
    ) {
        candidate = `${shortModel} ${formatNoun}`;
    } else {
        candidate =
            fmt === "formatted"
                ? "Formatted Transcript"
                : fmt === "text" || fmt === ""
                  ? "Plain Transcript"
                  : "Original Captions";
    }

    return buildUniqueTrackName(existingTracks, candidate);
}

const GENERIC_TRACK_NAME_REGEX =
    /^(?:subtitles|transcript|captions)(?:\s*\(\d+\))?$/i;

/**
 * Computes a clean display label and subtle secondary tag for a track pill/menu,
 * improving legacy generic names like "Subtitles" or "Subtitles (1)".
 */
export function getTrackDisplayMeta(track, index = 0) {
    const rawName = String(track?.name || "").trim();
    const isSubtitle = track?.format === "vtt" || track?.format === "srt";
    const lang = normalizeLanguageLabel(
        track?.targetLanguage || track?.sourceLanguage || "",
    );
    const shortModel = String(track?.modelOption || "")
        .trim()
        .replace(/^MAI-Transcribe-/i, "MAI ");

    let title = rawName || `Track ${index + 1}`;
    if (GENERIC_TRACK_NAME_REGEX.test(title)) {
        if (track?.targetLanguage && lang) {
            title = `${lang} Translation`;
        } else if (track?.isAlternative && shortModel) {
            title = `${shortModel} ${isSubtitle ? "Captions" : "Transcript"}`;
        } else if (lang) {
            title = `${lang} ${isSubtitle ? "Captions" : "Transcript"}`;
        } else if (shortModel && index > 0) {
            title = `${shortModel} ${isSubtitle ? "Captions" : "Transcript"}`;
        } else if (index === 0) {
            title = isSubtitle ? "Original Captions" : "Original Transcript";
        } else {
            title = isSubtitle
                ? `Captions v${index + 1}`
                : `Transcript v${index + 1}`;
        }
    }

    let badge = "";
    if (track?.isLive) {
        badge = "Live";
    } else if (shortModel && !title.includes(shortModel)) {
        badge = shortModel;
    } else if (isSubtitle) {
        badge = track?.format === "srt" ? "SRT" : "VTT";
    } else {
        badge = "Text";
    }

    return { title, badge };
}
