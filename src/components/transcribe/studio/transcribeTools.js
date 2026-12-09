// transcribeTools.js
// Contextual client-side tools giving the Concierge agent full visibility and
// control over transcripts and subtitles on the Transcribe Studio page.

import {
    countWords,
    deriveMediaDisplayName,
    extractPlainTextFromTrack,
    formatClockTime,
    parseSubtitleCues,
    rebuildVttFromCues,
} from "./studioUtils";

export const TRANSCRIBE_CONTEXTUAL_TOOLS = [
    {
        type: "function",
        icon: "🎙️",
        function: {
            name: "GetTranscriptState",
            description:
                "Get an overview of the active Transcribe Studio session: media title, type (audio/video), playback timestamp, active track index, and the list of all subtitle/transcript tracks with their names, formats, cue counts, and word counts.",
            descriptionAr:
                "احصل على نظرة عامة على جلسة التفريغ الحالية: عنوان الوسائط، النوع (صوت/فيديو)، موضع التشغيل، المسار النشط، وقائمة جميع مسارات الترجمة والنصوص.",
            parameters: {
                type: "object",
                properties: {
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing this inspection",
                    },
                },
                required: ["userMessage"],
            },
        },
    },
    {
        type: "function",
        icon: "📄",
        function: {
            name: "ReadTranscript",
            description:
                "Read cues (with cueIndex, timestamps, and text) or full text from a transcript track. Use startCue/endCue to paginate very long tracks (default up to 150 cues per call) or omit to read the whole track if concise.",
            descriptionAr:
                "اقرأ سطور الترجمة (مع الفهرس والتوقيت والنص) أو النص الكامل من أحد المسارات.",
            parameters: {
                type: "object",
                properties: {
                    trackIndex: {
                        type: "integer",
                        description:
                            "Zero-based track index. Defaults to the currently active track.",
                    },
                    startCue: {
                        type: "integer",
                        description:
                            "Optional 0-based start cue index for pagination (subtitle tracks only).",
                    },
                    endCue: {
                        type: "integer",
                        description:
                            "Optional 0-based inclusive end cue index for pagination (subtitle tracks only).",
                    },
                    includeFullText: {
                        type: "boolean",
                        description:
                            "When true, also returns joined plain text without timestamps.",
                    },
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing what you are reading",
                    },
                },
                required: ["userMessage"],
            },
        },
    },
    {
        type: "function",
        icon: "🔍",
        function: {
            name: "SearchTranscript",
            description:
                "Search for a word, phrase, or regex pattern across one or all transcript tracks, returning every matching cue with its trackIndex, cueIndex, timestamp, and text.",
            descriptionAr:
                "ابحث عن كلمة أو عبارة أو نمط في مسار واحد أو جميع المسارات مع إرجاع السطور المطابقة وتوقيتها.",
            parameters: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Text or regex pattern to search for",
                    },
                    isRegex: {
                        type: "boolean",
                        description:
                            "Treat query as a JavaScript regular expression (default false)",
                    },
                    caseSensitive: {
                        type: "boolean",
                        description: "Case-sensitive matching (default false)",
                    },
                    trackIndex: {
                        type: "integer",
                        description:
                            "Optional 0-based track index. Omit to search across all tracks.",
                    },
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing this search",
                    },
                },
                required: ["query", "userMessage"],
            },
        },
    },
    {
        type: "function",
        icon: "✏️",
        function: {
            name: "ReplaceInTranscript",
            description:
                "Find and replace text throughout a transcript track (or all tracks) — ideal for fixing spelling of names, terminology, or censoring words across all subtitles while preserving all cue timestamps.",
            descriptionAr:
                "ابحث واستبدل نصاً في مسار الترجمة (أو جميع المسارات) مع الحفاظ على التوقيت الزمني لجميع السطور.",
            parameters: {
                type: "object",
                properties: {
                    find: {
                        type: "string",
                        description: "Text or regex pattern to find",
                    },
                    replaceWith: {
                        type: "string",
                        description: "Replacement text",
                    },
                    trackIndex: {
                        type: "integer",
                        description:
                            "0-based track index. Defaults to the active track unless allTracks is true.",
                    },
                    allTracks: {
                        type: "boolean",
                        description:
                            "If true, apply the replacement across every non-live track.",
                    },
                    isRegex: {
                        type: "boolean",
                        description:
                            "Treat find as a regular expression (default false)",
                    },
                    caseSensitive: {
                        type: "boolean",
                        description: "Case-sensitive match (default false)",
                    },
                    wholeWord: {
                        type: "boolean",
                        description:
                            "Match whole words only using word boundaries (default false)",
                    },
                    dryRun: {
                        type: "boolean",
                        description:
                            "If true, preview matches without modifying any track.",
                    },
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing the replacement",
                    },
                },
                required: ["find", "replaceWith", "userMessage"],
            },
        },
    },
    {
        type: "function",
        icon: "📝",
        function: {
            name: "UpdateTranscriptCues",
            description:
                "Edit specific subtitle cues by cueIndex (preserving timestamps) or replace the full text of a plain/formatted transcript track. Changes apply immediately in the UI and persist.",
            descriptionAr:
                "عدّل سطور ترجمة محددة برقم السطر (مع الحفاظ على التوقيت) أو حدّث النص الكامل لمسار نصي.",
            parameters: {
                type: "object",
                properties: {
                    trackIndex: {
                        type: "integer",
                        description:
                            "0-based track index. Defaults to the currently active track.",
                    },
                    edits: {
                        type: "array",
                        description:
                            "Array of cue edits for VTT/SRT tracks: [{ cueIndex, text }].",
                        items: {
                            type: "object",
                            properties: {
                                cueIndex: { type: "integer" },
                                text: { type: "string" },
                            },
                            required: ["cueIndex", "text"],
                        },
                    },
                    fullText: {
                        type: "string",
                        description:
                            "Full replacement text for non-subtitle (plain/formatted) tracks, or raw VTT/SRT if replacing an entire subtitle file.",
                    },
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing these edits",
                    },
                },
                required: ["userMessage"],
            },
        },
    },
    {
        type: "function",
        icon: "🎛️",
        function: {
            name: "ManageTranscriptTrack",
            description:
                "Switch the active track, rename a track, create a new transcript/subtitle track (e.g. a cleaned or translated copy), or seek the media player to a specific timestamp in seconds.",
            descriptionAr:
                "بدّل المسار النشط، أعد تسمية مسار، أنشئ مساراً جديداً، أو انتقل بالمشغّل إلى توقيت محدد بالثواني.",
            parameters: {
                type: "object",
                properties: {
                    action: {
                        type: "string",
                        enum: ["select", "rename", "create", "seek"],
                        description: "Action to perform",
                    },
                    trackIndex: {
                        type: "integer",
                        description:
                            "0-based track index (for select or rename)",
                    },
                    name: {
                        type: "string",
                        description: "Track name (for rename or create)",
                    },
                    format: {
                        type: "string",
                        enum: ["vtt", "srt", "text"],
                        description:
                            "Format for a newly created track (default 'vtt' if text starts with WEBVTT, else 'text')",
                    },
                    text: {
                        type: "string",
                        description: "Content for a newly created track",
                    },
                    seekSeconds: {
                        type: "number",
                        description:
                            "Timestamp in seconds to jump the player to (for seek action)",
                    },
                    userMessage: {
                        type: "string",
                        description:
                            "Short user-friendly status message describing this action",
                    },
                },
                required: ["action", "userMessage"],
            },
        },
    },
];

function escapeRegExp(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSearchRegex(
    pattern,
    { isRegex = false, caseSensitive = false, wholeWord = false } = {},
) {
    const raw = isRegex ? String(pattern) : escapeRegExp(pattern);
    const wrapped = wholeWord ? `\\b(?:${raw})\\b` : raw;
    const flags = caseSensitive ? "g" : "gi";
    return new RegExp(wrapped, flags);
}

function summarizeTrack(track, index, activeIndex) {
    const isSubtitle = track?.format === "vtt" || track?.format === "srt";
    const cues = isSubtitle ? parseSubtitleCues(track?.text) : [];
    const plain = extractPlainTextFromTrack(track);
    return {
        trackIndex: index,
        name: track?.name || `Transcript ${index + 1}`,
        format: track?.format || "text",
        isActive: index === activeIndex,
        isLive: Boolean(track?.isLive),
        language: track?.targetLanguage || track?.sourceLanguage || null,
        model: track?.modelOption || null,
        cueCount: cues.length,
        wordCount: countWords(plain),
    };
}

/**
 * Builds a concise, up-to-date system context string for the sidebar agent
 * whenever the user is working in Transcribe Studio.
 */
export function buildTranscribePageContext({
    videoInformation,
    transcripts = [],
    activeTranscript = 0,
    currentTime = 0,
    mediaKind = "video",
}) {
    const mediaName =
        videoInformation?.displayName ||
        deriveMediaDisplayName(videoInformation?.videoUrl) ||
        "Untitled media";

    const trackSummaries = transcripts.map((tr, idx) => {
        const meta = summarizeTrack(tr, idx, activeTranscript);
        const parts = [
            `[${idx}] "${meta.name}" (${meta.format}`,
            meta.cueCount > 0
                ? `${meta.cueCount} cues`
                : `${meta.wordCount} words`,
        ];
        if (meta.language) parts.push(meta.language);
        if (meta.isActive) parts.push("ACTIVE");
        return `- ${parts.join(", ")})`;
    });

    const lines = [
        `The user is in Transcribe Studio working on ${mediaKind} file "${mediaName}" (playback at ${formatClockTime(currentTime)}).`,
    ];

    if (trackSummaries.length > 0) {
        lines.push(
            `Available transcript/subtitle tracks (${transcripts.length}):`,
        );
        lines.push(...trackSummaries);
        lines.push(
            "You have full visibility and edit control over these transcripts via GetTranscriptState, ReadTranscript, SearchTranscript, ReplaceInTranscript, UpdateTranscriptCues, and ManageTranscriptTrack. Always read or search the transcript directly with those tools before answering questions about its content or making edits.",
        );
    } else {
        lines.push(
            "No transcript tracks are present yet (transcription may still be running or not started).",
        );
    }

    return lines.join("\n");
}

/**
 * Creates the live tool handlers bound to TranscribeStudio refs & callbacks.
 */
export function createTranscribeToolHandlers({
    getState,
    onUpdateTrackByIndex,
    onSelectTrack,
    onRenameTrack,
    onCreateTrack,
    onSeek,
}) {
    const handlers = {
        GetTranscriptState: async () => {
            const {
                videoInformation,
                transcripts = [],
                activeTranscript = 0,
                currentTime = 0,
                mediaKind = "video",
            } = getState();

            return {
                success: true,
                data: {
                    mediaName:
                        videoInformation?.displayName ||
                        deriveMediaDisplayName(videoInformation?.videoUrl) ||
                        null,
                    mediaKind,
                    currentTimeSeconds: Math.round(currentTime * 10) / 10,
                    currentTimeFormatted: formatClockTime(currentTime),
                    activeTrackIndex: activeTranscript,
                    tracks: transcripts.map((tr, idx) =>
                        summarizeTrack(tr, idx, activeTranscript),
                    ),
                },
            };
        },

        ReadTranscript: async (toolInfo) => {
            const args = toolInfo?.toolArgs || toolInfo || {};
            const { transcripts = [], activeTranscript = 0 } = getState();
            const targetIdx = Number.isInteger(args.trackIndex)
                ? args.trackIndex
                : activeTranscript;
            const track = transcripts[targetIdx];

            if (!track) {
                return {
                    success: false,
                    error: `Track index ${targetIdx} does not exist. Available tracks: 0..${Math.max(0, transcripts.length - 1)}.`,
                };
            }

            const isSubtitle = track.format === "vtt" || track.format === "srt";
            if (!isSubtitle) {
                return {
                    success: true,
                    data: {
                        trackIndex: targetIdx,
                        name: track.name,
                        format: track.format || "text",
                        text: track.text || "",
                        wordCount: countWords(track.text || ""),
                    },
                };
            }

            const allCues = parseSubtitleCues(track.text);
            const start = Math.max(
                0,
                Number.isInteger(args.startCue) ? args.startCue : 0,
            );
            const defaultEnd = Math.min(allCues.length - 1, start + 149);
            const end = Number.isInteger(args.endCue)
                ? Math.min(allCues.length - 1, Math.max(start, args.endCue))
                : defaultEnd;
            const slice = allCues.slice(start, end + 1).map((c) => ({
                cueIndex: c.index,
                start: c.startLabel,
                startSeconds: c.startSeconds,
                endSeconds: c.endSeconds,
                text: c.text,
            }));

            return {
                success: true,
                data: {
                    trackIndex: targetIdx,
                    name: track.name,
                    format: track.format,
                    totalCues: allCues.length,
                    returnedRange:
                        slice.length > 0
                            ? [start, start + slice.length - 1]
                            : [],
                    hasMore: end < allCues.length - 1,
                    cues: slice,
                    ...(args.includeFullText
                        ? { fullText: extractPlainTextFromTrack(track) }
                        : {}),
                },
            };
        },

        SearchTranscript: async (toolInfo) => {
            const args = toolInfo?.toolArgs || toolInfo || {};
            const query = String(args.query || "");
            if (!query) {
                return { success: false, error: "Search query is required." };
            }

            let regex;
            try {
                regex = buildSearchRegex(query, {
                    isRegex: Boolean(args.isRegex),
                    caseSensitive: Boolean(args.caseSensitive),
                });
            } catch (err) {
                return {
                    success: false,
                    error: `Invalid regex pattern: ${err.message}`,
                };
            }

            const { transcripts = [] } = getState();
            const indices = Number.isInteger(args.trackIndex)
                ? [args.trackIndex]
                : transcripts.map((_, i) => i);

            const matches = [];
            for (const idx of indices) {
                const track = transcripts[idx];
                if (!track) continue;
                const isSubtitle =
                    track.format === "vtt" || track.format === "srt";
                if (isSubtitle) {
                    const cues = parseSubtitleCues(track.text);
                    for (const cue of cues) {
                        regex.lastIndex = 0;
                        if (regex.test(cue.text)) {
                            matches.push({
                                trackIndex: idx,
                                trackName: track.name,
                                cueIndex: cue.index,
                                timestamp: cue.startLabel,
                                startSeconds: cue.startSeconds,
                                text: cue.text,
                            });
                        }
                    }
                } else {
                    const lines = String(track.text || "").split(/\r?\n/);
                    lines.forEach((line, lineIdx) => {
                        regex.lastIndex = 0;
                        if (regex.test(line)) {
                            matches.push({
                                trackIndex: idx,
                                trackName: track.name,
                                lineIndex: lineIdx,
                                text: line,
                            });
                        }
                    });
                }
            }

            return {
                success: true,
                data: {
                    query,
                    matchCount: matches.length,
                    matches: matches.slice(0, 200),
                    truncated: matches.length > 200,
                },
            };
        },

        ReplaceInTranscript: async (toolInfo) => {
            const args = toolInfo?.toolArgs || toolInfo || {};
            const find = String(args.find || "");
            const replaceWith = String(args.replaceWith ?? "");
            if (!find) {
                return { success: false, error: "'find' text is required." };
            }

            let regex;
            try {
                regex = buildSearchRegex(find, {
                    isRegex: Boolean(args.isRegex),
                    caseSensitive: Boolean(args.caseSensitive),
                    wholeWord: Boolean(args.wholeWord),
                });
            } catch (err) {
                return {
                    success: false,
                    error: `Invalid regex pattern: ${err.message}`,
                };
            }

            const { transcripts = [], activeTranscript = 0 } = getState();
            const targetIndices = args.allTracks
                ? transcripts
                      .map((tr, i) => (tr?.isLive ? null : i))
                      .filter((i) => i !== null)
                : [
                      Number.isInteger(args.trackIndex)
                          ? args.trackIndex
                          : activeTranscript,
                  ];

            const results = [];
            let totalReplacements = 0;

            for (const idx of targetIndices) {
                const track = transcripts[idx];
                if (!track || track.isLive) continue;

                const isSubtitle =
                    track.format === "vtt" || track.format === "srt";
                if (isSubtitle) {
                    const cues = parseSubtitleCues(track.text);
                    const modifiedCueIndices = [];
                    let trackReplacements = 0;

                    const updatedCues = cues.map((cue) => {
                        let count = 0;
                        const nextText = cue.text.replace(regex, (...m) => {
                            count += 1;
                            if (args.isRegex) {
                                return m[0].replace(
                                    buildSearchRegex(find, {
                                        isRegex: true,
                                        caseSensitive: Boolean(
                                            args.caseSensitive,
                                        ),
                                        wholeWord: Boolean(args.wholeWord),
                                    }),
                                    replaceWith,
                                );
                            }
                            return replaceWith;
                        });
                        if (count > 0) {
                            trackReplacements += count;
                            modifiedCueIndices.push(cue.index);
                            return { ...cue, text: nextText };
                        }
                        return cue;
                    });

                    if (trackReplacements > 0 && !args.dryRun) {
                        onUpdateTrackByIndex?.(
                            idx,
                            rebuildVttFromCues(updatedCues),
                        );
                    }
                    totalReplacements += trackReplacements;
                    results.push({
                        trackIndex: idx,
                        trackName: track.name,
                        replacements: trackReplacements,
                        modifiedCueIndices,
                    });
                } else {
                    let count = 0;
                    const nextText = String(track.text || "").replace(
                        regex,
                        () => {
                            count += 1;
                            return replaceWith;
                        },
                    );
                    if (count > 0 && !args.dryRun) {
                        onUpdateTrackByIndex?.(idx, nextText);
                    }
                    totalReplacements += count;
                    results.push({
                        trackIndex: idx,
                        trackName: track.name,
                        replacements: count,
                    });
                }
            }

            return {
                success: true,
                data: {
                    dryRun: Boolean(args.dryRun),
                    totalReplacements,
                    tracks: results,
                },
            };
        },

        UpdateTranscriptCues: async (toolInfo) => {
            const args = toolInfo?.toolArgs || toolInfo || {};
            const { transcripts = [], activeTranscript = 0 } = getState();
            const targetIdx = Number.isInteger(args.trackIndex)
                ? args.trackIndex
                : activeTranscript;
            const track = transcripts[targetIdx];

            if (!track) {
                return {
                    success: false,
                    error: `Track index ${targetIdx} does not exist.`,
                };
            }
            if (track.isLive) {
                return {
                    success: false,
                    error: "Cannot directly edit a live streaming caption track.",
                };
            }

            if (typeof args.fullText === "string") {
                onUpdateTrackByIndex?.(targetIdx, args.fullText);
                return {
                    success: true,
                    data: {
                        trackIndex: targetIdx,
                        name: track.name,
                        updatedFullText: true,
                    },
                };
            }

            const edits = Array.isArray(args.edits) ? args.edits : [];
            if (edits.length === 0) {
                return {
                    success: false,
                    error: "Provide either 'edits' (array of { cueIndex, text }) or 'fullText'.",
                };
            }

            const isSubtitle = track.format === "vtt" || track.format === "srt";
            if (!isSubtitle) {
                return {
                    success: false,
                    error: `Track "${track.name}" is plain text, not VTT/SRT subtitles. Pass 'fullText' instead.`,
                };
            }

            const cues = parseSubtitleCues(track.text);
            const editMap = new Map(
                edits.map((e) => [Number(e.cueIndex), String(e.text ?? "")]),
            );
            const appliedIndices = [];
            const updatedCues = cues.map((cue) => {
                if (editMap.has(cue.index)) {
                    appliedIndices.push(cue.index);
                    return { ...cue, text: editMap.get(cue.index) };
                }
                return cue;
            });

            if (appliedIndices.length === 0) {
                return {
                    success: false,
                    error: `None of the requested cueIndex values matched cues 0..${Math.max(0, cues.length - 1)}.`,
                };
            }

            onUpdateTrackByIndex?.(targetIdx, rebuildVttFromCues(updatedCues));
            return {
                success: true,
                data: {
                    trackIndex: targetIdx,
                    name: track.name,
                    updatedCueCount: appliedIndices.length,
                    updatedCueIndices: appliedIndices,
                },
            };
        },

        ManageTranscriptTrack: async (toolInfo) => {
            const args = toolInfo?.toolArgs || toolInfo || {};
            const { transcripts = [] } = getState();

            if (args.action === "select") {
                const idx = Number(args.trackIndex);
                if (!Number.isInteger(idx) || !transcripts[idx]) {
                    return {
                        success: false,
                        error: `Invalid trackIndex ${args.trackIndex}.`,
                    };
                }
                onSelectTrack?.(idx);
                return {
                    success: true,
                    data: {
                        activeTrackIndex: idx,
                        name: transcripts[idx].name,
                    },
                };
            }

            if (args.action === "rename") {
                const idx = Number(args.trackIndex);
                const nextName = String(args.name || "").trim();
                if (!Number.isInteger(idx) || !transcripts[idx] || !nextName) {
                    return {
                        success: false,
                        error: "Provide a valid trackIndex and non-empty name.",
                    };
                }
                onRenameTrack?.(idx, nextName);
                return {
                    success: true,
                    data: { trackIndex: idx, name: nextName },
                };
            }

            if (args.action === "create") {
                const text = String(args.text || "");
                const name = String(args.name || "Edited Transcript").trim();
                if (!text.trim()) {
                    return {
                        success: false,
                        error: "Provide non-empty 'text' when creating a track.",
                    };
                }
                const inferredFormat =
                    args.format ||
                    (text.trim().startsWith("WEBVTT") ? "vtt" : "text");
                const newIndex = onCreateTrack?.({
                    name,
                    format: inferredFormat,
                    text,
                });
                return {
                    success: true,
                    data: {
                        trackIndex: newIndex,
                        name,
                        format: inferredFormat,
                    },
                };
            }

            if (args.action === "seek") {
                const sec = Number(args.seekSeconds);
                if (!Number.isFinite(sec) || sec < 0) {
                    return {
                        success: false,
                        error: "Provide a non-negative seekSeconds number.",
                    };
                }
                onSeek?.(sec);
                return {
                    success: true,
                    data: {
                        seekSeconds: sec,
                        formatted: formatClockTime(sec),
                    },
                };
            }

            return {
                success: false,
                error: `Unsupported action "${args.action}".`,
            };
        },
    };

    // ChatContent.js looks up client-side tool handlers by lowercased tool name.
    // Expose both lowercase (runtime dispatch) and PascalCase (direct callers/tests).
    const normalized = { ...handlers };
    for (const [key, fn] of Object.entries(handlers)) {
        normalized[key.toLowerCase()] = fn;
    }
    return normalized;
}
