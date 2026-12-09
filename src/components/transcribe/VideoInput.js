"use client";

import {
    ArrowLeftIcon,
    ArrowRightIcon,
    Loader2Icon,
    UploadIcon,
} from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import config from "../../../config";
import { ServerContext, AuthContext } from "../../App";
import { LanguageContext } from "../../contexts/LanguageProvider";
import {
    getVideoDuration,
    VIDEO_EXTENSIONS,
    AUDIO_EXTENSIONS,
    MEDIA_MIME_TYPES,
} from "../../utils/mediaUtils";
import { uploadTranscriptionFile } from "../../utils/transcriptionUpload";
import { isYoutubeUrl } from "../../utils/urlUtils";
import VideoSelector from "./VideoSelector";

export const isValidUrl = (url) => {
    try {
        new URL(url);
        return true;
    } catch (error) {
        return false;
    }
};

const MAX_VIDEO_DURATION = 3600; // 60 minutes in seconds

export const checkDuration = async (duration) => {
    if (duration > MAX_VIDEO_DURATION) {
        return {
            warning: true,
            message:
                "Video is longer than 60 minutes and may be very slow to process. For best results, use videos shorter than 60 minutes.",
        };
    }
    return { warning: false };
};

export const isCloudStorageUrl = (url) => {
    const cloudStoragePatterns = [
        ".blob.core.windows.net/", // Azure
        "storage.googleapis.com/", // Google Cloud Storage
        "storage.cloud.google.com/",
        "s3.amazonaws.com/", // AWS S3
        "s3-[a-z0-9-]+.amazonaws.com/", // AWS S3 with region
        "cloudfront.net/", // AWS CloudFront
        "digitaloceanspaces.com/", // DigitalOcean Spaces
    ];

    return cloudStoragePatterns.some((pattern) =>
        url.match(new RegExp(pattern, "i")),
    );
};

export const checkVideoUrl = async (url, { verified = false, signal } = {}) => {
    // Early return for YouTube URLs
    if (isYoutubeUrl(url)) {
        return true;
    }

    let video = null;
    let metadataTimeout;
    let onAbort;
    try {
        const isCloudUrl = isCloudStorageUrl(url);

        if (!isCloudUrl && !verified) {
            try {
                const response = await fetch(url, { method: "HEAD" });
                const contentType = response.headers.get("content-type");
                if (!contentType || !/^(video|audio)\//.test(contentType)) {
                    return false;
                }
            } catch (error) {
                console.warn(
                    "HEAD request failed, continuing with video element check:",
                    error,
                );
                // Continue even if HEAD request fails - some servers might block HEAD
            }
        }

        // Check video duration
        video = document.createElement("video");
        video.preload = "metadata";
        video.crossOrigin = "anonymous";

        const durationPromise = new Promise((resolve, reject) => {
            onAbort = () => reject(new Error("URL validation canceled"));
            if (signal?.aborted) {
                onAbort();
                return;
            }
            signal?.addEventListener("abort", onAbort, { once: true });
            metadataTimeout = setTimeout(() => {
                if (verified || isCloudUrl) resolve(0);
                else reject(new Error("Media metadata timed out"));
            }, 5000);
            video.onloadedmetadata = () => {
                resolve(video.duration);
            };
            video.onerror = (e) => {
                if (isCloudUrl || verified) {
                    resolve(0);
                } else {
                    console.error("❌ Video loading error:", e);
                    reject(e);
                }
            };
        });

        let safeUrl;
        try {
            const parsed = new URL(url);
            if (
                parsed.protocol !== "https:" &&
                parsed.protocol !== "http:" &&
                parsed.protocol !== "blob:"
            ) {
                return false;
            }
            safeUrl = parsed.href;
        } catch {
            return false;
        }
        video.src = safeUrl;

        const duration = await durationPromise;
        if (duration > 0) {
            // Only check duration if we got a valid duration
            const durationCheck = await checkDuration(duration);
            if (durationCheck?.warning) {
                return durationCheck;
            }
        }
        return true;
    } catch (error) {
        if (signal?.aborted) return false;
        console.error("Error checking video URL:", error);
        return error.message || false;
    } finally {
        clearTimeout(metadataTimeout);
        signal?.removeEventListener("abort", onAbort);
        // Clean up
        if (video) {
            video.onloadedmetadata = null;
            video.onerror = null;
            video.removeAttribute?.("src");
            video.load?.();
            video.remove();
        }
    }
};

function VideoInput({
    url,
    setUrl,
    setVideoInformation,
    onUploadStart,
    onUploadComplete,
}) {
    const { t } = useTranslation();
    const [fileUploading, setFileUploading] = useState(false);
    const [fileUploadError, setFileUploadError] = useState(null);
    const [videoSelectorError, setVideoSelectorError] = useState(null);
    const [showVideoSelector, setShowVideoSelector] = useState(false);
    const { serverUrl } = useContext(ServerContext);
    const { user } = useContext(AuthContext);
    // Use default user contextId (not :chat, so they don't appear in chat file collections)
    const contextId = user?.contextId;
    const [uploadProgress, setUploadProgress] = useState(0);
    const [confirmingUpload, setConfirmingUpload] = useState(false);
    const uploadController = useRef(null);
    const urlController = useRef(null);
    const [validatingUrl, setValidatingUrl] = useState(false);
    const [urlError, setUrlError] = useState(null);
    const isMounted = useRef(false);
    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
            uploadController.current?.abort();
            urlController.current?.abort();
        };
    }, []);
    const { direction } = useContext(LanguageContext);
    const [durationWarning, setDurationWarning] = useState(null);

    // Function to handle file upload and post it to the API
    const handleFileUpload = async (event) => {
        urlController.current?.abort();
        setValidatingUrl(false);
        setUrlError(null);
        setFileUploading(true);
        setFileUploadError(null);
        setUploadProgress(0);
        setConfirmingUpload(false);
        setUrl("");
        setDurationWarning(null);
        onUploadStart?.(); // Notify parent that upload is starting

        const file = event.target.files[0];

        // Check file duration
        try {
            const duration = await getVideoDuration(file);
            const durationCheck = await checkDuration(duration);

            if (durationCheck?.warning) {
                setDurationWarning({ message: t(durationCheck.message), file });
                setFileUploading(false);
                return;
            }
        } catch (error) {
            console.error("Error checking video duration:", error);
            setFileUploading(false);
            setFileUploadError({
                message: t("Error checking video duration."),
            });
            return;
        }

        await processFileUpload(file);
    };

    const processFileUpload = async (file) => {
        if (!isMounted.current) return;
        setFileUploading(true);

        // Add file type validation using the imported MIME types
        const supportedVideoTypes = MEDIA_MIME_TYPES.filter(
            (type) => type && type.startsWith("video/"),
        );
        const supportedAudioTypes = MEDIA_MIME_TYPES.filter(
            (type) => type && type.startsWith("audio/"),
        );

        // Prefer MIME type check when available
        let isSupported = [
            ...supportedVideoTypes,
            ...supportedAudioTypes,
        ].includes(file?.type);

        // If MIME type is missing or unhelpful, fall back to checking the file extension against known audio/video extensions.
        if (!isSupported) {
            try {
                const fileName = file?.name || "";
                const extension = fileName.includes(".")
                    ? fileName.slice(fileName.lastIndexOf(".")).toLowerCase()
                    : "";

                const allExtensions = [
                    ...VIDEO_EXTENSIONS,
                    ...AUDIO_EXTENSIONS,
                ];

                if (extension && allExtensions.includes(extension)) {
                    isSupported = true;
                }
            } catch (err) {
                // Ignore and treat as unsupported below.
            }
        }

        if (!isSupported) {
            setFileUploading(false);
            setFileUploadError({
                message: t(
                    "Unsupported file type. Please upload a video or audio file.",
                ),
            });
            return;
        }

        // Keep upload recovery scoped to this attempt and cancel it on close.
        uploadController.current?.abort();
        const controller = new AbortController();
        uploadController.current = controller;
        try {
            const data = await uploadTranscriptionFile(file, {
                contextId,
                signal: controller.signal,
                onRecovery: () => setConfirmingUpload(true),
                onProgress: setUploadProgress,
                serverUrl: config.endpoints.mediaHelper(serverUrl),
            });

            if (controller.signal.aborted) return;
            const fileUrl = data.url || "";
            setUrl(fileUrl);
            setVideoInformation({
                videoUrl: fileUrl,
                transcriptionUrl: null,
            });
            setFileUploading(false);
            onUploadComplete?.(); // Notify parent that upload is complete
        } catch (error) {
            if (controller.signal.aborted) return;
            console.error("File upload error:", error);
            setFileUploadError({
                message:
                    error.message || t("File upload failed. Please try again."),
            });
            setFileUploading(false);
            onUploadComplete?.(); // Notify parent that upload failed
        }
    };

    const handleUrlValidation = async () => {
        if (urlController.current && !urlController.current.signal.aborted)
            return;
        setUrlError(null);
        if (!isValidUrl(url)) {
            setShowVideoSelector(true);
            return;
        }

        if (isYoutubeUrl(url)) {
            setShowVideoSelector(true);
            return;
        }
        const controller = new AbortController();
        urlController.current = controller;
        setValidatingUrl(true);
        try {
            let mediaUrl = url.trim();
            let verified = false;
            if (!isCloudStorageUrl(mediaUrl)) {
                const response = await fetch("/api/transcribe/source", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: mediaUrl }),
                    signal: controller.signal,
                });
                if (!response.ok) throw new Error("Media source unavailable");
                const source = await response.json();
                if (!source.url) throw new Error("Media source unavailable");
                mediaUrl = source.url;
                verified = true;
            }
            if (controller.signal.aborted) return;
            const result = await checkVideoUrl(mediaUrl, {
                verified,
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            if (result === true) {
                setUrl(mediaUrl);
                setVideoInformation({
                    videoUrl: mediaUrl,
                    transcriptionUrl: null,
                });
            } else if (typeof result === "object" && result.warning) {
                setDurationWarning({
                    message: t(result.message),
                    url: mediaUrl,
                });
            } else {
                throw new Error("Media source unavailable");
            }
        } catch {
            if (!controller.signal.aborted)
                setUrlError(
                    t(
                        "Unable to open this media link. Check that it is public and has not expired, or upload the file.",
                    ),
                );
        } finally {
            if (urlController.current === controller) {
                urlController.current = null;
                if (isMounted.current) setValidatingUrl(false);
            }
        }
    };

    return (
        <div dir={direction} className="flex flex-col gap-2 mb-5">
            {durationWarning ? (
                <div className="border border-amber-300 dark:border-amber-700/50 bg-amber-50 dark:bg-gray-900/95 p-4 rounded-md mb-4">
                    <p className="text-amber-800 dark:text-amber-300 mb-3">
                        {durationWarning.message}
                    </p>
                    <div className="flex gap-2 mt-3">
                        <button
                            className="lb-outline-secondary text-sm px-3 py-1.5"
                            onClick={() => setDurationWarning(null)}
                        >
                            {t("Cancel")}
                        </button>
                        <button
                            className="lb-warning text-sm"
                            onClick={() => {
                                if (durationWarning.file) {
                                    processFileUpload(durationWarning.file);
                                } else if (durationWarning.url) {
                                    setUrl(durationWarning.url);
                                    setVideoInformation({
                                        videoUrl: durationWarning.url,
                                        transcriptionUrl:
                                            durationWarning.transcriptionUrl ||
                                            null,
                                    });
                                }
                                setDurationWarning(null);
                            }}
                        >
                            {t("Continue anyway")}
                        </button>
                    </div>
                </div>
            ) : fileUploading ? (
                <div className="flex flex-col items-center justify-center gap-4 py-8">
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                        <Loader2Icon className="w-4 h-4 animate-spin" />
                        <span>
                            {confirmingUpload
                                ? t("Confirming your upload...")
                                : `${t("Processing media...")} ${Math.round(uploadProgress)}%`}
                        </span>
                    </div>
                </div>
            ) : showVideoSelector ? (
                <>
                    {videoSelectorError && (
                        <p className="text-red-600 dark:text-red-400 text-sm mb-2">
                            {videoSelectorError.message}
                        </p>
                    )}
                    <VideoSelector
                        url={url}
                        onClose={() => setShowVideoSelector(false)}
                        onSelect={async (v) => {
                            try {
                                const result = await checkVideoUrl(v.videoUrl);
                                if (result === true) {
                                    setUrl(v.videoUrl);
                                    setVideoInformation({
                                        videoUrl: v.videoUrl,
                                        transcriptionUrl: v.transcriptionUrl,
                                    });
                                    setShowVideoSelector(false);
                                    setVideoSelectorError(null);
                                } else if (
                                    typeof result === "object" &&
                                    result.warning
                                ) {
                                    setDurationWarning({
                                        message: result.message,
                                        url: v.videoUrl,
                                        transcriptionUrl: v.transcriptionUrl,
                                    });
                                    setShowVideoSelector(false);
                                } else {
                                    setVideoSelectorError({
                                        message: t(
                                            "Invalid video URL or format",
                                        ),
                                    });
                                }
                            } catch (error) {
                                console.error("Error validating video:", error);
                                setVideoSelectorError({
                                    message: t("Error validating video"),
                                });
                            }
                        }}
                    />
                </>
            ) : (
                <>
                    <div className="w-full">
                        <input
                            placeholder={t(
                                "Audio or video URL e.g. https://mywebsite.com/video.mp4",
                            )}
                            value={url}
                            className={`lb-input w-full`}
                            type="text"
                            size="sm"
                            onChange={(e) => {
                                urlController.current?.abort();
                                setValidatingUrl(false);
                                setUrlError(null);
                                setUrl(e.target.value);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    handleUrlValidation();
                                }
                            }}
                        />
                    </div>

                    {urlError && (
                        <p
                            role="alert"
                            className="text-sm text-red-600 dark:text-red-400 break-words"
                        >
                            {urlError}
                        </p>
                    )}

                    <div className="url-loading-row flex gap-2 items-center grow ">
                        <button
                            disabled={!url || validatingUrl}
                            className="lb-primary min-h-10 flex gap-1 ps-4 pe-3 items-center"
                            onClick={handleUrlValidation}
                        >
                            {validatingUrl
                                ? t("Checking media link...")
                                : t("Next")}{" "}
                            {validatingUrl ? (
                                <Loader2Icon className="w-4 h-4 animate-spin" />
                            ) : direction === "rtl" ? (
                                <ArrowLeftIcon className="w-4 h-4" />
                            ) : (
                                <ArrowRightIcon className="w-4 h-4" />
                            )}
                        </button>
                    </div>

                    <span className="text-xs text-neutral-500">
                        {t(
                            "NOTE: If you use a URL from a streaming service like YouTube, we will search the internal database for the video and use that instead.",
                        )}
                    </span>

                    <div className="flex justify-center w-full">
                        <div className="flex items-center my-4">
                            <div className="w-16 border-t border-gray-300"></div>
                            <span className="px-4 text-sm text-gray-500">
                                {t("OR")}
                            </span>
                            <div className="flex-1 border-t border-gray-300 w-16"></div>
                        </div>
                    </div>

                    <div className="flex justify-center w-full">
                        <div className="flex flex-col gap-4">
                            <div
                                className="border-2 border-dashed border-gray-300 rounded-lg p-8 w-full max-w-xl hover:border-primary-500 transition-colors"
                                onDragOver={(e) => {
                                    e.preventDefault();
                                    e.currentTarget.classList.add(
                                        "border-primary-500",
                                    );
                                }}
                                onDragLeave={(e) => {
                                    e.currentTarget.classList.remove(
                                        "border-primary-500",
                                    );
                                }}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    e.currentTarget.classList.remove(
                                        "border-primary-500",
                                    );
                                    const file = e.dataTransfer.files[0];
                                    const event = { target: { files: [file] } };
                                    handleFileUpload(event);
                                }}
                            >
                                <div className="text-center max-w-96">
                                    <label className="lb-outline-secondary text-sm flex gap-2 items-center cursor-pointer justify-center w-64 mx-auto mb-3">
                                        <input
                                            type="file"
                                            className="hidden"
                                            accept="video/*,audio/*"
                                            onChange={handleFileUpload}
                                            disabled={fileUploading}
                                        />
                                        {fileUploading ? (
                                            <>
                                                <Loader2Icon className="w-4 h-4 animate-spin" />
                                                {t("Uploading...")}{" "}
                                                {Math.round(uploadProgress)}%
                                            </>
                                        ) : (
                                            <>
                                                <UploadIcon className="w-4 h-4" />
                                                {t("Choose a file")}
                                            </>
                                        )}
                                    </label>
                                    <p className="text-sm text-gray-500 mb-2">
                                        {t("or drag and drop here")}
                                    </p>
                                    <p className="text-xs text-gray-400">
                                        {t("Supported formats")}:{" "}
                                        {[
                                            ...VIDEO_EXTENSIONS,
                                            ...AUDIO_EXTENSIONS,
                                        ]
                                            .map((ext) =>
                                                ext
                                                    .toUpperCase()
                                                    .replace(".", ""),
                                            )
                                            .join(", ")}
                                        <br />
                                        {t("Maximum file size")}: 500MB
                                    </p>
                                </div>
                            </div>
                            {fileUploadError && (
                                <p className="text-red-600 dark:text-red-400 text-sm mt-2">
                                    {fileUploadError.message}
                                </p>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export default VideoInput;
