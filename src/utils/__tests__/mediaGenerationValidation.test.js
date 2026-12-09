import {
    assertMediaGenerationInputs,
    requiresReferenceVideo,
} from "../mediaGenerationValidation.js";

const task = (mode, input = {}) => ({
    model: "replicate-seedance-2.5",
    settings: {
        models: { "replicate-seedance-2.5": { generationMode: mode } },
    },
    ...input,
});

test.each(["edit", "extend"])(
    "%s rejects missing, image-only, and empty videos before enqueue",
    (mode) => {
        expect(
            requiresReferenceVideo(task(mode).model, { generationMode: mode }),
        ).toBe(true);
        for (const input of [
            {},
            { inputImageUrl: "https://example.com/photo.png" },
            { inputVideoUrl: " " },
        ]) {
            expect(() =>
                assertMediaGenerationInputs(task(mode, input)),
            ).toThrow("Attach a reference video");
        }
        expect(() =>
            assertMediaGenerationInputs(
                task(mode, { inputVideoUrl: "https://example.com/video.mp4" }),
            ),
        ).not.toThrow();
    },
);

test("text-only generation and unrelated models remain valid", () => {
    expect(() => assertMediaGenerationInputs(task("generate"))).not.toThrow();
    expect(() =>
        assertMediaGenerationInputs({ ...task("edit"), model: "other" }),
    ).not.toThrow();
});

test.each(["replicate-seedance-2.5", "replicate-seedance-2.0"])(
    "%s validates frame/reference combinations before enqueue",
    (model) => {
        const metadata = {
            model,
            inputImageUrl: "https://example.com/first.png",
            inputImageRole: "start_frame",
        };
        expect(() =>
            assertMediaGenerationInputs({
                ...metadata,
                inputImageUrl2: "https://example.com/end.png",
                inputImageRole2: "end_frame",
            }),
        ).not.toThrow();
        for (const extra of [
            {
                inputImageUrl2: "https://example.com/ref.png",
                inputImageRole2: "reference",
            },
            { inputVideoUrl: "https://example.com/video.mp4" },
            { inputAudioUrl: "https://example.com/audio.mp3" },
        ])
            expect(() =>
                assertMediaGenerationInputs({ ...metadata, ...extra }),
            ).toThrow("cannot be combined");
        expect(() =>
            assertMediaGenerationInputs({
                ...metadata,
                inputImageRole: "end_frame",
            }),
        ).toThrow("requires a start frame");
    },
);

test("FLUX storyboard and continuation are mutually exclusive, and larger storyboards require a duration", () => {
    const metadata = {
        model: "replicate-flux-3",
        inputImageUrl: "https://example.com/1.png",
    };
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            inputVideoUrl: "https://example.com/video.mp4",
        }),
    ).toThrow("either FLUX");
    const storyboard = {
        ...metadata,
        inputImageUrl2: "https://example.com/2.png",
        inputImageUrl3: "https://example.com/3.png",
    };
    expect(() => assertMediaGenerationInputs(storyboard)).toThrow(
        "Choose a duration",
    );
    expect(() =>
        assertMediaGenerationInputs({
            ...storyboard,
            settings: { models: { "replicate-flux-3": { duration: 10 } } },
        }),
    ).not.toThrow();
});

test("Veo rejects known incompatible containers, including signed URLs", () => {
    for (const input of [
        { inputVideoUrl: "https://example.com/clip.MOV?sig=test" },
        {
            inputVideoUrl: "https://example.com/file",
            inputVideoMimeType: "video/quicktime",
        },
    ]) {
        expect(() =>
            assertMediaGenerationInputs({
                model: "veo-3.1-generate",
                ...input,
            }),
        ).toThrow("MP4");
    }
    expect(() =>
        assertMediaGenerationInputs({
            model: "veo-3.1-generate",
            inputVideoUrl: "https://example.com/clip.mp4?sig=test",
        }),
    ).not.toThrow();
});

test("Grok validates source duration when available, independent of requested output duration", () => {
    const metadata = {
        model: "replicate-grok-imagine-video",
        inputVideoUrl: "https://example.com/video.mp4",
    };
    expect(() =>
        assertMediaGenerationInputs({ ...metadata, inputVideoDuration: 8.8 }),
    ).toThrow("8.7 seconds");
    expect(() =>
        assertMediaGenerationInputs({ ...metadata, inputVideoDuration: 8.7 }),
    ).not.toThrow();
});

test("validates video metadata only for the selected model", () => {
    const metadata = {
        model: "replicate-runway-aleph-2",
        inputVideoUrl: "https://example.com/source.mp4",
    };
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            inputVideoSizeBytes: 16000000,
        }),
    ).toThrow(/under 16 MB/);
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            inputVideoSizeBytes: 15999999,
        }),
    ).not.toThrow();
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            model: "veo-3.1-generate",
            inputVideoFrameRate: 59.94,
        }),
    ).toThrow(/24 fps/);
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            model: "veo-3.1-generate",
            inputVideoFrameRate: 24,
        }),
    ).not.toThrow();
    expect(() =>
        assertMediaGenerationInputs({
            ...metadata,
            model: "unrelated",
            inputVideoSizeBytes: 20000000,
            inputVideoFrameRate: 60,
        }),
    ).not.toThrow();
});

test("Kling checks the combined length of videos and excludes extracted frames", () => {
    const metadata = {
        model: "replicate-kling-v4-flash",
        references: [
            { type: "video", duration: 12 },
            { type: "video", duration: 9 },
        ],
    };
    expect(() => assertMediaGenerationInputs(metadata)).toThrow("20 seconds");
    metadata.references[1].role = "start_frame";
    expect(() => assertMediaGenerationInputs(metadata)).not.toThrow();
});

test("H3 supports a last frame alone and requires a visual reference with audio", () => {
    const frame = { type: "image", role: "end_frame" };
    const audio = { type: "audio" };
    const validate = (...references) =>
        assertMediaGenerationInputs({
            model: "replicate-minimax-h3-lite",
            references,
        });
    expect(() => validate(frame)).not.toThrow();
    expect(() => validate(audio)).toThrow("reference image or video");
    expect(() => validate(frame, audio)).toThrow(
        "first/last frames or reference media",
    );
    expect(() => validate({ type: "image" }, audio)).not.toThrow();
});

test("Omni 1.2 limits first-to-last-frame interpolation to ten seconds", () => {
    const model = "replicate-gemini-omni-1.2-flash";
    const validate = (duration) =>
        assertMediaGenerationInputs({
            model,
            settings: { models: { [model]: { duration } } },
            references: [
                { type: "image", role: "start_frame" },
                { type: "image", role: "end_frame" },
            ],
        });
    expect(() => validate(10)).not.toThrow();
    expect(() => validate(11)).toThrow("10 seconds");
});
