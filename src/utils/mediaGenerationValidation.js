export const REFERENCE_VIDEO_REQUIRED =
    "Attach a reference video to edit or extend it.";

export function requiresReferenceVideo(modelId, modelSettings = {}) {
    return (
        modelId === "replicate-seedance-2.5" &&
        ["edit", "extend"].includes(modelSettings.generationMode)
    );
}

function references(metadata, type) {
    if (Array.isArray(metadata.references))
        return metadata.references.filter((ref) => ref.type === type);
    const prefix = `input${type[0].toUpperCase()}${type.slice(1)}`;
    const result = [];
    for (let i = 1; i <= (type === "image" ? 30 : 10); i++) {
        const suffix = i === 1 ? "" : String(i);
        const url = metadata[`${prefix}Url${suffix}`];
        if (typeof url === "string" && url.trim())
            result.push({
                url,
                role: metadata[`${prefix}Role${suffix}`],
                sizeBytes: metadata[`${prefix}SizeBytes${suffix}`],
                frameRate: metadata[`${prefix}FrameRate${suffix}`],
                duration: metadata[`${prefix}Duration${suffix}`],
                mimeType: metadata[`${prefix}MimeType${suffix}`],
            });
    }
    if (type === "audio" && metadata.inputAudios?.length)
        return metadata.inputAudios;
    return result;
}

function reject(message, code = "INVALID_MEDIA_INPUT") {
    throw Object.assign(new Error(message), { status: 400, code });
}

export function assertMediaGenerationInputs(metadata = {}) {
    const settings = metadata.settings?.models?.[metadata.model] || {};
    const images = references(metadata, "image");
    const videos = references(metadata, "video");
    const audio = references(metadata, "audio");
    if (requiresReferenceVideo(metadata.model, settings) && !videos.length)
        reject(REFERENCE_VIDEO_REQUIRED, "REFERENCE_VIDEO_REQUIRED");
    if (/^replicate-seedance-2[.-]/.test(metadata.model || "")) {
        const frames = images.filter((ref) =>
            ["start_frame", "end_frame"].includes(ref.role),
        );
        if (
            frames.some((ref) => ref.role === "end_frame") &&
            !frames.some((ref) => ref.role === "start_frame")
        ) {
            reject("An end frame requires a start frame.");
        }
        if (
            frames.length &&
            (images.length > frames.length || videos.length || audio.length)
        ) {
            reject(
                "Seedance first and last frames cannot be combined with reference images, video, or audio.",
            );
        }
    }
    // A video used as a frame is converted to an image before submission.
    const inputVideos = videos.filter(
        (ref) => !["start_frame", "end_frame"].includes(ref.role),
    );
    if (
        ["replicate-kling-v4.0", "replicate-kling-v4-flash"].includes(
            metadata.model,
        )
    ) {
        const limit = metadata.model === "replicate-kling-v4-flash" ? 20 : 30;
        if (settings.videoReferenceType === "base" && !inputVideos.length)
            reject("Attach the video to edit first.");
        if (
            inputVideos.some(
                (video) => Number(video.sizeBytes ?? video.size) > 300_000_000,
            )
        )
            reject("Each Kling video must be 300 MB or smaller.");
        if (
            inputVideos.some(
                (video) => video.duration > 0 && video.duration < 3,
            )
        )
            reject("Each Kling video must be at least 3 seconds long.");
        if (
            inputVideos.reduce(
                (sum, video) => sum + (Number(video.duration) || 0),
                0,
            ) > limit
        )
            reject(
                `Kling reference videos must total ${limit} seconds or less.`,
            );
    }
    if (
        [
            "replicate-minimax-h3",
            "replicate-minimax-h3-lite",
            "replicate-minimax-h3-highspeed",
        ].includes(metadata.model)
    ) {
        if (
            inputVideos.reduce(
                (sum, video) => sum + (Number(video.duration) || 0),
                0,
            ) > 15
        )
            reject("H3 reference videos must total 15 seconds or less.");
        const frames = [...images, ...videos].filter((ref) =>
            ["start_frame", "end_frame"].includes(ref.role),
        );
        const refs = images.filter(
            (ref) => !["start_frame", "end_frame"].includes(ref.role),
        );
        if (
            frames.length &&
            (refs.length || inputVideos.length || audio.length)
        )
            reject("Choose first/last frames or reference media for H3.");
        if (audio.length && !refs.length && !inputVideos.length)
            reject("H3 reference audio needs a reference image or video.");
    }
    if (metadata.model === "replicate-gemini-omni-1.2-flash") {
        if (inputVideos.some((video) => Number(video.duration) > 15))
            reject("Omni video edits require a source of 15 seconds or less.");
        if (
            settings.duration > 10 &&
            [...images, ...videos].some((ref) => ref.role === "end_frame")
        )
            reject(
                "Omni first-to-last-frame clips can be at most 10 seconds long.",
            );
    }
    if (metadata.model === "replicate-flux-3") {
        if (images.length && videos.length)
            reject(
                "Choose either FLUX storyboard images or a continuation video.",
            );
        if (
            images.length >= 3 &&
            (settings.duration == null ||
                [-1, "auto"].includes(settings.duration))
        ) {
            reject(
                "Choose a duration for a FLUX storyboard with three or more images.",
            );
        }
    }
    if (
        metadata.model === "replicate-runway-aleph-2" &&
        videos.some(
            (video) => Number(video.sizeBytes ?? video.size) >= 16_000_000,
        )
    ) {
        reject(
            "Runway Aleph 2 requires a video under 16 MB. Compress or trim the source before editing.",
        );
    }
    if (/^veo-/.test(metadata.model || "")) {
        for (const video of videos) {
            const fps = Number(video.frameRate);
            if (Number.isFinite(fps) && fps > 0 && Math.abs(fps - 24) > 0.05) {
                reject(
                    "Veo video extension requires 24 fps. Export the source at 24 fps before extending it.",
                );
            }
            const extension = String(video.url || "")
                .split(/[?#]/)[0]
                .match(/\.([a-z0-9]+)$/i)?.[1]
                ?.toLowerCase();
            if (
                (extension && extension !== "mp4") ||
                (video.mimeType && video.mimeType !== "video/mp4")
            ) {
                reject(
                    "Veo video extension requires an MP4 video. Convert the source before extending it.",
                );
            }
        }
    }
    if (
        metadata.model === "replicate-grok-imagine-video" &&
        videos.some((video) => Number(video.duration) > 8.7)
    ) {
        reject(
            "Grok Imagine input video must be 8.7 seconds or shorter. Trim the source before generating.",
        );
    }
}

export function mediaGenerationInputError(metadata) {
    try {
        assertMediaGenerationInputs(metadata);
        return "";
    } catch (error) {
        return error.message;
    }
}
