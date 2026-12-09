import {
    buildDownloadContent,
    buildSmartTrackName,
    buildTimestampedTextFromCues,
    buildUniqueTrackName,
    countWords,
    deriveMediaDisplayName,
    extractPlainTextFromTrack,
    filterCuesByQuery,
    findActiveCueIndex,
    formatClockTime,
    generateWaveformPeaks,
    getAvailableTranscribeModels,
    getTrackDisplayMeta,
    isAudioSourceUrl,
    parseSubtitleCues,
    rebuildVttFromCues,
    resolveMediaKind,
    sanitizeSafeMediaUrl,
    stripSubtitleMarkup,
} from "../studioUtils";

const SAMPLE_VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.500
Welcome to the broadcast studio.

2
00:00:05.000 --> 00:00:09.000
Today we discuss renewable energy in the Middle East.

3
00:00:10.000 --> 00:00:13.000
Thank you for joining us.`;

describe("studioUtils", () => {
    it("parses VTT cues, locates active cue, filters by search, and rebuilds VTT", () => {
        const cues = parseSubtitleCues(SAMPLE_VTT);
        expect(cues).toHaveLength(3);
        expect(cues[0].startLabel).toBe("0:01");
        expect(cues[1].startSeconds).toBe(5);

        expect(findActiveCueIndex(cues, 2.2)).toBe(0);
        expect(findActiveCueIndex(cues, 4.7)).toBe(0);
        expect(findActiveCueIndex(cues, 6.5)).toBe(1);
        expect(findActiveCueIndex(cues, 0.2)).toBe(-1);

        const matches = filterCuesByQuery(cues, "renewable");
        expect(matches).toHaveLength(1);
        expect(matches[0].index).toBe(1);

        const edited = cues.map((c) =>
            c.index === 0 ? { ...c, text: "Edited intro." } : c,
        );
        const rebuilt = rebuildVttFromCues(edited);
        expect(rebuilt).toContain("WEBVTT");
        expect(rebuilt).toContain("Edited intro.");
        expect(parseSubtitleCues(rebuilt)[0].text).toBe("Edited intro.");
    });

    it("extracts reading prose, timestamped text, and download formats", () => {
        const track = { name: "Subtitles", format: "vtt", text: SAMPLE_VTT };
        const prose = extractPlainTextFromTrack(track);
        expect(prose).toContain("Welcome to the broadcast studio.");
        expect(prose).not.toContain("-->");
        expect(countWords(prose)).toBeGreaterThan(10);

        const cues = parseSubtitleCues(SAMPLE_VTT);
        const timestamped = buildTimestampedTextFromCues(cues);
        expect(timestamped).toContain("[0:05] Today we discuss");

        const srt = buildDownloadContent(track, "srt");
        expect(srt).toContain("00:00:01,000 --> 00:00:04,500");

        const txt = buildDownloadContent(track, "txt");
        expect(txt).toContain("Welcome to the broadcast studio.");
        expect(txt).not.toContain("WEBVTT");
    });

    it("formats clock times, detects audio URLs, and derives readable media names", () => {
        expect(formatClockTime(0)).toBe("0:00");
        expect(formatClockTime(65)).toBe("1:05");
        expect(formatClockTime(3661)).toBe("1:01:01");

        expect(
            isAudioSourceUrl(
                "https://storage.blob.core.windows.net/c/global/transcriptions/id/interview.mp3?sig=1",
            ),
        ).toBe(true);
        expect(isAudioSourceUrl("https://example.com/clip.wav")).toBe(true);
        expect(isAudioSourceUrl("https://example.com/clip.mp4")).toBe(false);
        expect(isAudioSourceUrl("https://www.youtube.com/watch?v=abc")).toBe(
            false,
        );

        expect(
            deriveMediaDisplayName(
                "https://storage.blob.core.windows.net/c/global/transcriptions/id/morning%20brief.mp3?sv=2024",
            ),
        ).toBe("morning brief.mp3");
        expect(
            deriveMediaDisplayName("https://www.youtube.com/watch?v=xyz"),
        ).toBe("YouTube Video");
    });

    it("deduplicates track names and lists enabled transcription models", () => {
        expect(
            buildUniqueTrackName(
                [{ name: "Subtitles" }, { name: "Subtitles (1)" }],
                "Subtitles",
            ),
        ).toBe("Subtitles (2)");

        const models = getAvailableTranscribeModels(
            { maiTranscribeEnabled: true, xaiTranscribeEnabled: true },
            false,
        );
        expect(models.map((m) => m.value)).toEqual(
            expect.arrayContaining([
                "MAI-Transcribe-2",
                "Whisper",
                "xAI + Gemini",
                "Gemini",
            ]),
        );
        expect(
            getAvailableTranscribeModels({ maiTranscribeEnabled: true }, true),
        ).toEqual([{ value: "Gemini", label: "Gemini", hint: "YouTube" }]);
    });

    it("resolves audio vs video media kind reliably and generates deterministic waveform peaks", () => {
        expect(
            resolveMediaKind(
                { mediaKind: "audio" },
                "https://storage.blob.core.windows.net/c/opaque-id",
            ),
        ).toBe("audio");
        expect(
            resolveMediaKind(
                { mimeType: "audio/mp4" },
                "https://storage.blob.core.windows.net/c/clip.mp4",
            ),
        ).toBe("audio");
        expect(
            resolveMediaKind(
                { displayName: "voice-note.m4a" },
                "https://storage.blob.core.windows.net/c/opaque-id",
            ),
        ).toBe("audio");
        expect(
            resolveMediaKind(
                { mimeType: "video/mp4" },
                "https://storage.blob.core.windows.net/c/clip.mp4",
            ),
        ).toBe("video");
        expect(
            resolveMediaKind({}, "https://www.youtube.com/watch?v=abc"),
        ).toBe("video");

        const peaksA = generateWaveformPeaks("podcast.mp3", 48);
        const peaksB = generateWaveformPeaks("podcast.mp3", 48);
        expect(peaksA).toHaveLength(48);
        expect(peaksA).toEqual(peaksB);
        expect(peaksA.every((p) => p >= 0.14 && p <= 1)).toBe(true);
    });

    it("builds descriptive smart track names and improves legacy generic track display labels", () => {
        expect(
            buildSmartTrackName({
                responseFormat: "vtt",
                language: "ar",
            }),
        ).toBe("Arabic Captions");
        expect(
            buildSmartTrackName({
                translationLanguage: "French",
            }),
        ).toBe("French Translation");
        expect(
            buildSmartTrackName({
                responseFormat: "vtt",
                modelOption: "Whisper",
                isAlternative: true,
            }),
        ).toBe("Whisper Captions");

        expect(
            getTrackDisplayMeta({ name: "Subtitles", format: "vtt" }, 0),
        ).toEqual({ title: "Original Captions", badge: "VTT" });
        expect(
            getTrackDisplayMeta(
                { name: "Arabic Translation", format: "vtt" },
                1,
            ),
        ).toEqual({ title: "Arabic Translation", badge: "VTT" });
    });

    it("strips nested/malformed subtitle markup and rejects unsafe media URL schemes", () => {
        expect(stripSubtitleMarkup("<i>Hello</i> <sc<script>ript>world")).toBe(
            "Hello riptworld",
        );
        expect(
            stripSubtitleMarkup("<script>alert(1)</script>safe"),
        ).not.toContain("<");
        expect(sanitizeSafeMediaUrl("https://example.com/clip.mp4?sig=1")).toBe(
            "https://example.com/clip.mp4?sig=1",
        );
        expect(sanitizeSafeMediaUrl("/api/image-proxy?url=abc")).toBe(
            "/api/image-proxy?url=abc",
        );
        expect(sanitizeSafeMediaUrl("/api/image-proxy?url=abc<script>")).toBe(
            "/api/image-proxy?url=abc%3Cscript%3E",
        );
        expect(sanitizeSafeMediaUrl("/api/../../etc/passwd")).toBe("");
        expect(sanitizeSafeMediaUrl("//evil.example/api/x")).toBe("");
        expect(sanitizeSafeMediaUrl("javascript:alert(1)")).toBe("");
        expect(sanitizeSafeMediaUrl("data:text/html,<script>")).toBe("");
    });
});
