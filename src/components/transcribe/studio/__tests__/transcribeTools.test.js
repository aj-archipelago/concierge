import {
    TRANSCRIBE_CONTEXTUAL_TOOLS,
    buildTranscribePageContext,
    createTranscribeToolHandlers,
} from "../transcribeTools";

const SAMPLE_VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
Welcome back, Mohammed is live from London.

2
00:00:05.000 --> 00:00:09.000
Mohammed reports on clean energy investments.`;

describe("transcribeTools", () => {
    it("exports bilingual tool schemas and builds live page context", () => {
        expect(TRANSCRIBE_CONTEXTUAL_TOOLS.map((t) => t.function.name)).toEqual(
            [
                "GetTranscriptState",
                "ReadTranscript",
                "SearchTranscript",
                "ReplaceInTranscript",
                "UpdateTranscriptCues",
                "ManageTranscriptTrack",
            ],
        );
        for (const tool of TRANSCRIBE_CONTEXTUAL_TOOLS) {
            expect(tool.function.description).toBeTruthy();
            expect(tool.function.descriptionAr).toBeTruthy();
        }

        const ctx = buildTranscribePageContext({
            videoInformation: { displayName: "briefing.mp3" },
            transcripts: [
                { name: "English Captions", format: "vtt", text: SAMPLE_VTT },
            ],
            activeTranscript: 0,
            currentTime: 6,
            mediaKind: "audio",
        });
        expect(ctx).toContain('audio file "briefing.mp3"');
        expect(ctx).toContain("English Captions");
        expect(ctx).toContain("ReplaceInTranscript");
    });

    it("reads, searches, replaces, edits cues, and manages tracks cleanly", async () => {
        const state = {
            videoInformation: { displayName: "interview.mp3" },
            transcripts: [
                { name: "Original Captions", format: "vtt", text: SAMPLE_VTT },
            ],
            activeTranscript: 0,
            currentTime: 5,
            mediaKind: "audio",
        };
        const onSeek = jest.fn();

        const handlers = createTranscribeToolHandlers({
            getState: () => state,
            onUpdateTrackByIndex: (idx, nextText) => {
                state.transcripts[idx] = {
                    ...state.transcripts[idx],
                    text: nextText,
                };
            },
            onSelectTrack: (idx) => {
                state.activeTranscript = idx;
            },
            onRenameTrack: (idx, name) => {
                state.transcripts[idx] = { ...state.transcripts[idx], name };
            },
            onCreateTrack: (track) => {
                state.transcripts.push(track);
                state.activeTranscript = state.transcripts.length - 1;
                return state.activeTranscript;
            },
            onSeek,
        });

        const overview = await handlers.gettranscriptstate({});
        expect(overview.success).toBe(true);
        expect(overview.data.tracks[0].cueCount).toBe(2);

        const read = await handlers.readtranscript({ trackIndex: 0 });
        expect(read.success).toBe(true);
        expect(read.data.cues).toHaveLength(2);
        expect(read.data.cues[0].text).toContain("Mohammed");

        const search = await handlers.searchtranscript({ query: "mohammed" });
        expect(search.success).toBe(true);
        expect(search.data.matchCount).toBe(2);

        // Fix name spelling across all cues (lowercase key matches ChatContent dispatch)
        const replaced = await handlers.replaceintranscript({
            find: "Mohammed",
            replaceWith: "Muhammad",
        });
        expect(replaced.success).toBe(true);
        expect(replaced.data.totalReplacements).toBe(2);
        expect(state.transcripts[0].text).toContain("Muhammad is live");
        expect(state.transcripts[0].text).not.toContain("Mohammed");

        // Targeted cue edit
        const edited = await handlers.updatetranscriptcues({
            edits: [{ cueIndex: 1, text: "Muhammad reports on solar energy." }],
        });
        expect(edited.success).toBe(true);
        expect(state.transcripts[0].text).toContain(
            "Muhammad reports on solar energy.",
        );

        // Rename, create, and seek
        await handlers.managetranscripttrack({
            action: "rename",
            trackIndex: 0,
            name: "English Captions",
        });
        expect(state.transcripts[0].name).toBe("English Captions");

        const created = await handlers.managetranscripttrack({
            action: "create",
            name: "Clean Copy",
            text: "Clean text",
        });
        expect(created.success).toBe(true);
        expect(state.transcripts).toHaveLength(2);

        await handlers.managetranscripttrack({
            action: "seek",
            seekSeconds: 12,
        });
        expect(onSeek).toHaveBeenCalledWith(12);
    });
});
