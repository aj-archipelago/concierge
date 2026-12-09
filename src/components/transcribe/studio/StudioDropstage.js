"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "../../../../app/utils/axios-client";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    AudioLines,
    CheckCircle2,
    ChevronDown,
    ClipboardPaste,
    Clock,
    FileAudio,
    FileText,
    Link2,
    Loader2,
    SlidersHorizontal,
    Upload,
    XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import config from "../../../../config";
import { AuthContext, ServerContext } from "../../../App";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import {
    AUDIO_EXTENSIONS,
    MEDIA_MIME_TYPES,
    VIDEO_EXTENSIONS,
    getVideoDuration,
} from "../../../utils/mediaUtils";
import { uploadTranscriptionFile } from "../../../utils/transcriptionUpload";
import { isYoutubeUrl } from "../../../utils/urlUtils";
import {
    checkDuration,
    checkVideoUrl,
    isCloudStorageUrl,
    isValidUrl,
} from "../VideoInput";
import VideoSelector from "../VideoSelector";
import {
    getDefaultTranscribeModelOption,
    supportsSubtitleLayoutTranscribeOption,
    supportsWordTimestampedTranscribeOption,
} from "../transcribeQueries";
import {
    TRANSCRIPTION_LANGUAGES,
    deriveMediaDisplayName,
    getAvailableTranscribeModels,
    isAudioSourceUrl,
} from "./studioUtils";

const OUTPUT_MODES = [
    { id: "vtt", label: "Subtitles" },
    { id: "formatted", label: "Formatted" },
    { id: "text", label: "Plain text" },
];

export default function StudioDropstage({
    defaults,
    onDefaultsChange,
    onMediaReady,
    onOpenPasteOrUpload,
    onOpenRecentTask,
}) {
    const { t } = useTranslation();
    const { direction = "ltr" } = useContext(LanguageContext) || {};
    const { serverUrl } = useContext(ServerContext) || {};
    const serverContext = useContext(ServerContext) || {};
    const { user } = useContext(AuthContext) || {};
    const contextId = user?.contextId;

    const [dragActive, setDragActive] = useState(false);
    const [urlInput, setUrlInput] = useState("");
    const [urlError, setUrlError] = useState("");
    const [validatingUrl, setValidatingUrl] = useState(false);
    const [showVideoSelector, setShowVideoSelector] = useState(false);
    const [videoSelectorError, setVideoSelectorError] = useState("");

    const [fileUploading, setFileUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [confirmingUpload, setConfirmingUpload] = useState(false);
    const [uploadingFilename, setUploadingFilename] = useState("");
    const [fileUploadError, setFileUploadError] = useState("");
    const [durationWarning, setDurationWarning] = useState(null);

    const [showAdvanced, setShowAdvanced] = useState(false);

    const fileInputRef = useRef(null);
    const uploadControllerRef = useRef(null);
    const urlControllerRef = useRef(null);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            uploadControllerRef.current?.abort();
            urlControllerRef.current?.abort();
        };
    }, []);

    const { data: recentTasksData } = useQuery({
        queryKey: ["transcribeStudioRecentTasks", user?._id],
        enabled: Boolean(user?._id),
        staleTime: 30_000,
        queryFn: async () => {
            const { data } = await axios.get("/api/tasks?limit=25");
            const requests = Array.isArray(data?.requests) ? data.requests : [];
            return requests
                .filter((task) => task?.type === "transcribe")
                .slice(0, 6);
        },
    });
    const recentTasks = recentTasksData || [];

    const defaultModelOption = getDefaultTranscribeModelOption(
        urlInput,
        serverContext.xaiTranscribeEnabled,
        serverContext.xaiTranscribeDefaultEnabled,
        serverContext.transcribeDefaultModelOption,
    );
    const activeModel = defaults?.modelOption || defaultModelOption;
    const availableModels = getAvailableTranscribeModels(
        serverContext,
        isYoutubeUrl(urlInput),
    );
    const supportsWordTiming =
        supportsWordTimestampedTranscribeOption(activeModel);
    const supportsLayout = supportsSubtitleLayoutTranscribeOption(activeModel);

    const detectFileMediaKind = (file) => {
        if (String(file?.type || "").startsWith("audio/")) return "audio";
        if (isAudioSourceUrl(file?.name || "")) return "audio";
        return "video";
    };

    const startFileUpload = async (file) => {
        if (!file || !mountedRef.current) return;
        const supportedTypes = MEDIA_MIME_TYPES.filter(
            (type) =>
                type &&
                (type.startsWith("video/") || type.startsWith("audio/")),
        );
        let isSupported = supportedTypes.includes(file.type);
        if (!isSupported) {
            const fileName = file.name || "";
            const ext = fileName.includes(".")
                ? fileName.slice(fileName.lastIndexOf(".")).toLowerCase()
                : "";
            if (
                ext &&
                [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS].includes(ext)
            ) {
                isSupported = true;
            }
        }
        if (!isSupported) {
            setFileUploadError(
                t(
                    "Unsupported file type. Please upload a video or audio file.",
                ),
            );
            setFileUploading(false);
            return;
        }

        uploadControllerRef.current?.abort();
        const controller = new AbortController();
        uploadControllerRef.current = controller;
        setFileUploading(true);
        setUploadingFilename(file.name || "");
        setFileUploadError("");
        setUploadProgress(0);
        setConfirmingUpload(false);

        try {
            const data = await uploadTranscriptionFile(file, {
                contextId,
                signal: controller.signal,
                onRecovery: () => setConfirmingUpload(true),
                onProgress: setUploadProgress,
                serverUrl: config.endpoints.mediaHelper(serverUrl),
            });
            if (controller.signal.aborted || !mountedRef.current) return;
            const fileUrl = data?.url || "";
            const mediaKind = detectFileMediaKind(file);
            setFileUploading(false);
            onMediaReady?.({
                videoUrl: fileUrl,
                transcriptionUrl: null,
                displayName: file.name || deriveMediaDisplayName(fileUrl),
                mediaKind,
                mimeType: file.type || "",
            });
        } catch (error) {
            if (controller.signal.aborted || !mountedRef.current) return;
            setFileUploadError(
                error?.message || t("File upload failed. Please try again."),
            );
            setFileUploading(false);
        }
    };

    const handlePickedFile = async (file) => {
        if (!file) return;
        urlControllerRef.current?.abort();
        setValidatingUrl(false);
        setUrlError("");
        setFileUploadError("");
        setDurationWarning(null);
        setUploadingFilename(file.name || "");
        setFileUploading(true);

        try {
            const duration = await getVideoDuration(file);
            const durationCheck = await checkDuration(duration);
            if (durationCheck?.warning) {
                setDurationWarning({
                    message: t(durationCheck.message),
                    file,
                });
                setFileUploading(false);
                return;
            }
        } catch {
            // Allow upload even if browser cannot probe duration
        }
        await startFileUpload(file);
    };

    const handleUrlSubmit = async () => {
        const trimmed = urlInput.trim();
        if (!trimmed || validatingUrl) return;
        setUrlError("");
        setFileUploadError("");
        setDurationWarning(null);

        if (!isValidUrl(trimmed) || isYoutubeUrl(trimmed)) {
            setShowVideoSelector(true);
            return;
        }

        urlControllerRef.current?.abort();
        const controller = new AbortController();
        urlControllerRef.current = controller;
        setValidatingUrl(true);

        try {
            let mediaUrl = trimmed;
            let verified = false;
            let resolvedContentType = "";
            if (!isCloudStorageUrl(mediaUrl)) {
                const response = await fetch("/api/transcribe/source", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: mediaUrl }),
                    signal: controller.signal,
                });
                if (!response.ok) throw new Error("Media source unavailable");
                const source = await response.json();
                if (!source?.url) throw new Error("Media source unavailable");
                mediaUrl = source.url;
                resolvedContentType = source.contentType || "";
                verified = true;
            }
            if (controller.signal.aborted) return;
            const result = await checkVideoUrl(mediaUrl, {
                verified,
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;

            const detectedKind =
                resolvedContentType.startsWith("audio/") ||
                isAudioSourceUrl(mediaUrl)
                    ? "audio"
                    : "video";

            if (result === true) {
                onMediaReady?.({
                    videoUrl: mediaUrl,
                    transcriptionUrl: null,
                    displayName: deriveMediaDisplayName(mediaUrl),
                    mediaKind: detectedKind,
                    mimeType: resolvedContentType,
                });
            } else if (typeof result === "object" && result.warning) {
                setDurationWarning({
                    message: t(result.message),
                    url: mediaUrl,
                    mediaKind: detectedKind,
                    mimeType: resolvedContentType,
                });
            } else {
                throw new Error("Media source unavailable");
            }
        } catch {
            if (!controller.signal.aborted && mountedRef.current) {
                setUrlError(
                    t(
                        "Unable to open this media link. Check that it is public and has not expired, or upload the file.",
                    ),
                );
            }
        } finally {
            if (urlControllerRef.current === controller) {
                urlControllerRef.current = null;
                if (mountedRef.current) setValidatingUrl(false);
            }
        }
    };

    const handleCancelUpload = () => {
        uploadControllerRef.current?.abort();
        setFileUploading(false);
        setUploadProgress(0);
        setConfirmingUpload(false);
    };

    return (
        <div
            dir={direction}
            data-testid="transcribe-studio-dropstage"
            className="mx-auto flex w-full max-w-3xl flex-col items-center space-y-6 py-4 pb-10 sm:py-8"
        >
            {/* Calm, Centered Editorial Intro */}
            <div className="flex max-w-xl flex-col items-center space-y-2.5 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500/15 to-indigo-500/15 text-sky-600 ring-1 ring-sky-500/20 dark:from-sky-400/20 dark:to-indigo-400/20 dark:text-sky-300 dark:ring-sky-400/25">
                    <AudioLines className="h-6 w-6" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white sm:text-3xl">
                    {t(
                        "Turn any audio or video into editable text & subtitles",
                    )}
                </h2>
                <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                    {t(
                        "Drop a recording, paste a public link or YouTube URL — live synced cues, instant search, and one-click translation.",
                    )}
                </p>
            </div>

            {/* Single Unified, Minimal-Friction Drop & Link Surface */}
            <div
                onDragEnter={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                }}
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                }}
                onDragLeave={(e) => {
                    e.preventDefault();
                    if (!e.currentTarget.contains(e.relatedTarget)) {
                        setDragActive(false);
                    }
                }}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (file) handlePickedFile(file);
                }}
                className={cn(
                    "w-full overflow-hidden rounded-3xl border bg-white/90 shadow-sm backdrop-blur-sm transition-all duration-200 dark:bg-gray-900/90",
                    dragActive
                        ? "border-sky-400 bg-sky-50/70 shadow-lg ring-4 ring-sky-400/20 dark:border-sky-400 dark:bg-sky-950/40"
                        : "border-gray-200/80 dark:border-gray-800",
                )}
            >
                <div className="p-6 sm:p-8">
                    {durationWarning ? (
                        <div
                            role="alert"
                            className="flex flex-col items-center space-y-4 py-4 text-center"
                        >
                            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                                <AlertTriangle className="h-5 w-5" />
                            </div>
                            <p className="max-w-md text-sm text-amber-900 dark:text-amber-200">
                                {durationWarning.message}
                            </p>
                            <div className="flex flex-wrap justify-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDurationWarning(null)}
                                    className="min-h-10 rounded-full border border-gray-300 bg-white px-4 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                                >
                                    {t("Cancel")}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const pending = durationWarning;
                                        setDurationWarning(null);
                                        if (pending.file) {
                                            startFileUpload(pending.file);
                                        } else if (pending.url) {
                                            onMediaReady?.({
                                                videoUrl: pending.url,
                                                transcriptionUrl:
                                                    pending.transcriptionUrl ||
                                                    null,
                                                displayName:
                                                    deriveMediaDisplayName(
                                                        pending.url,
                                                    ),
                                                mediaKind: pending.mediaKind,
                                                mimeType: pending.mimeType,
                                            });
                                        }
                                    }}
                                    className="min-h-10 rounded-full bg-amber-600 px-5 text-xs font-medium text-white hover:bg-amber-700"
                                >
                                    {t("Continue anyway")}
                                </button>
                            </div>
                        </div>
                    ) : fileUploading ? (
                        <div
                            data-testid="studio-upload-progress"
                            className="flex flex-col items-center space-y-4 py-6 text-center"
                        >
                            <Loader2 className="h-7 w-7 animate-spin text-sky-600 dark:text-sky-400" />
                            <div className="space-y-1">
                                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                    {uploadingFilename ||
                                        t("Uploading media...")}
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    {confirmingUpload
                                        ? t("Confirming your upload...")
                                        : `${t("Processing media...")} ${Math.round(uploadProgress)}%`}
                                </p>
                            </div>
                            <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-300"
                                    style={{
                                        width: `${Math.min(100, Math.max(6, Math.round(uploadProgress)))}%`,
                                    }}
                                />
                            </div>
                            <button
                                type="button"
                                onClick={handleCancelUpload}
                                className="min-h-9 rounded-full px-4 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                            >
                                {t("Cancel")}
                            </button>
                        </div>
                    ) : showVideoSelector ? (
                        <div className="space-y-2">
                            {videoSelectorError ? (
                                <p
                                    role="alert"
                                    className="text-center text-sm text-red-600 dark:text-red-400"
                                >
                                    {videoSelectorError}
                                </p>
                            ) : null}
                            <VideoSelector
                                url={urlInput}
                                onClose={() => {
                                    setShowVideoSelector(false);
                                    setVideoSelectorError("");
                                }}
                                onSelect={async (selected) => {
                                    try {
                                        const result = await checkVideoUrl(
                                            selected.videoUrl,
                                        );
                                        if (result === true) {
                                            setShowVideoSelector(false);
                                            setVideoSelectorError("");
                                            onMediaReady?.({
                                                videoUrl: selected.videoUrl,
                                                transcriptionUrl:
                                                    selected.transcriptionUrl,
                                                displayName:
                                                    deriveMediaDisplayName(
                                                        selected.videoUrl,
                                                    ),
                                                mediaKind: isAudioSourceUrl(
                                                    selected.videoUrl,
                                                )
                                                    ? "audio"
                                                    : "video",
                                            });
                                        } else if (
                                            typeof result === "object" &&
                                            result.warning
                                        ) {
                                            setShowVideoSelector(false);
                                            setDurationWarning({
                                                message: result.message,
                                                url: selected.videoUrl,
                                                transcriptionUrl:
                                                    selected.transcriptionUrl,
                                            });
                                        } else {
                                            setVideoSelectorError(
                                                t(
                                                    "Invalid video URL or format",
                                                ),
                                            );
                                        }
                                    } catch {
                                        setVideoSelectorError(
                                            t("Error validating video"),
                                        );
                                    }
                                }}
                            />
                        </div>
                    ) : (
                        <div className="flex flex-col items-center space-y-6">
                            {/* Centered Drop Target */}
                            <div
                                role="button"
                                tabIndex={0}
                                onClick={() => fileInputRef.current?.click()}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        fileInputRef.current?.click();
                                    }
                                }}
                                className={cn(
                                    "group flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all",
                                    dragActive
                                        ? "border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/30"
                                        : "border-gray-200 bg-gray-50/50 hover:border-sky-400 hover:bg-sky-50/30 dark:border-gray-800 dark:bg-gray-800/30 dark:hover:border-sky-600 dark:hover:bg-sky-950/20",
                                )}
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="video/*,audio/*"
                                    className="hidden"
                                    data-testid="studio-file-input"
                                    onChange={(e) => {
                                        const picked = e.target.files?.[0];
                                        if (picked) handlePickedFile(picked);
                                        e.target.value = "";
                                    }}
                                />
                                <span className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-sky-600 px-6 text-sm font-medium text-white shadow-sm transition-all group-hover:bg-sky-700 group-hover:shadow">
                                    <Upload className="h-4 w-4" />
                                    {dragActive
                                        ? t("Drop your audio or video to start")
                                        : t("Choose a file")}
                                </span>
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    {t(
                                        "Drop an audio or video file here, or click to browse",
                                    )}
                                </p>
                                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                                    {t("MP4, MOV, MP3, WAV, M4A, OGG & more")} ·{" "}
                                    {t("Up to 500MB")}
                                </p>
                            </div>

                            {fileUploadError ? (
                                <p
                                    role="alert"
                                    className="text-center text-sm text-red-600 dark:text-red-400"
                                >
                                    {fileUploadError}
                                </p>
                            ) : null}

                            {/* Integrated Pill URL Bar */}
                            <div className="w-full space-y-2">
                                <div className="flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50/80 p-1.5 ps-4 transition-colors focus-within:border-sky-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15 dark:border-gray-700 dark:bg-gray-800/70 dark:focus-within:border-sky-500 dark:focus-within:bg-gray-800">
                                    <Link2
                                        className="h-4 w-4 shrink-0 text-gray-400"
                                        aria-hidden="true"
                                    />
                                    <input
                                        type="text"
                                        value={urlInput}
                                        onChange={(e) => {
                                            urlControllerRef.current?.abort();
                                            setValidatingUrl(false);
                                            setUrlError("");
                                            setUrlInput(e.target.value);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleUrlSubmit();
                                            }
                                        }}
                                        placeholder={t(
                                            "Or paste a video/audio link, shortened media URL, or YouTube link...",
                                        )}
                                        aria-label={t(
                                            "Paste media URL or YouTube link",
                                        )}
                                        className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 placeholder-gray-400 focus:outline-none dark:text-gray-100 dark:placeholder-gray-500"
                                    />
                                    <button
                                        type="button"
                                        disabled={
                                            !urlInput.trim() || validatingUrl
                                        }
                                        onClick={handleUrlSubmit}
                                        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-gray-900 px-4 text-xs font-medium text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-sky-600 dark:hover:bg-sky-500"
                                    >
                                        {validatingUrl ? (
                                            <>
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                <span className="hidden sm:inline">
                                                    {t(
                                                        "Checking media link...",
                                                    )}
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <span>
                                                    {t("Transcribe link")}
                                                </span>
                                                {direction === "rtl" ? (
                                                    <ArrowLeft className="h-3.5 w-3.5" />
                                                ) : (
                                                    <ArrowRight className="h-3.5 w-3.5" />
                                                )}
                                            </>
                                        )}
                                    </button>
                                </div>
                                {urlError ? (
                                    <p
                                        role="alert"
                                        className="text-center text-xs text-red-600 dark:text-red-400"
                                    >
                                        {urlError}
                                    </p>
                                ) : null}
                            </div>
                        </div>
                    )}
                </div>

                {/* Minimal Centered Preferences Footer inside the Dropstage */}
                {!fileUploading && !durationWarning && !showVideoSelector ? (
                    <div className="border-t border-gray-100 bg-gray-50/60 px-6 py-4 dark:border-gray-800 dark:bg-gray-900/50">
                        <div className="flex flex-wrap items-center justify-center gap-2.5">
                            {/* Segmented Output Pill */}
                            <div
                                role="radiogroup"
                                aria-label={t("Output format")}
                                className="inline-flex rounded-full bg-gray-200/70 p-0.5 dark:bg-gray-800"
                            >
                                {OUTPUT_MODES.map((mode) => {
                                    const active =
                                        (defaults?.responseFormat || "vtt") ===
                                        mode.id;
                                    return (
                                        <button
                                            key={mode.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() =>
                                                onDefaultsChange?.({
                                                    responseFormat: mode.id,
                                                })
                                            }
                                            className={cn(
                                                "min-h-8 rounded-full px-3.5 text-xs font-medium transition-all",
                                                active
                                                    ? "bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
                                                    : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100",
                                            )}
                                        >
                                            {t(mode.label)}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Language Pill */}
                            <select
                                aria-label={t("Language")}
                                value={defaults?.language || ""}
                                onChange={(e) =>
                                    onDefaultsChange?.({
                                        language: e.target.value,
                                    })
                                }
                                className="min-h-9 rounded-full border border-gray-200 bg-white px-3.5 text-xs font-medium text-gray-700 focus:border-sky-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                            >
                                {TRANSCRIPTION_LANGUAGES.map((lang) => (
                                    <option
                                        key={lang.value || "auto"}
                                        value={lang.value}
                                    >
                                        {t(lang.label)}
                                    </option>
                                ))}
                            </select>

                            {/* Progressive Disclosure Options Pill */}
                            <button
                                type="button"
                                onClick={() => setShowAdvanced((v) => !v)}
                                aria-expanded={showAdvanced}
                                className={cn(
                                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors",
                                    showAdvanced
                                        ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                                        : "border-gray-200 bg-white text-gray-600 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300",
                                )}
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                <span>{t("Model & timing")}</span>
                                <ChevronDown
                                    className={cn(
                                        "h-3.5 w-3.5 transition-transform",
                                        showAdvanced && "rotate-180",
                                    )}
                                />
                            </button>
                        </div>

                        {showAdvanced ? (
                            <div className="mx-auto mt-4 grid max-w-xl grid-cols-1 gap-3 border-t border-gray-200/70 pt-4 dark:border-gray-800 sm:grid-cols-3">
                                <label className="block space-y-1 text-start">
                                    <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                                        {t("Model")}
                                    </span>
                                    <select
                                        value={activeModel}
                                        disabled={isYoutubeUrl(urlInput)}
                                        onChange={(e) =>
                                            onDefaultsChange?.({
                                                modelOption: e.target.value,
                                            })
                                        }
                                        className="min-h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                                    >
                                        {availableModels.map((m) => (
                                            <option
                                                key={m.value}
                                                value={m.value}
                                            >
                                                {t(m.label)}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                {(defaults?.responseFormat || "vtt") ===
                                "vtt" ? (
                                    <label className="block space-y-1 text-start">
                                        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                                            {t("Subtitle timing")}
                                        </span>
                                        <select
                                            value={
                                                defaults?.timingPreset ||
                                                "phraseLevel"
                                            }
                                            onChange={(e) =>
                                                onDefaultsChange?.({
                                                    timingPreset:
                                                        e.target.value,
                                                })
                                            }
                                            className="min-h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                                        >
                                            <option value="phraseLevel">
                                                {t("Phrase level")}
                                            </option>
                                            {supportsWordTiming ? (
                                                <option value="wordLevel">
                                                    {t("Word level")}
                                                </option>
                                            ) : null}
                                            {supportsLayout ? (
                                                <option value="horizontal">
                                                    {t("Horizontal")}
                                                </option>
                                            ) : null}
                                            {supportsLayout ? (
                                                <option value="vertical">
                                                    {t("Vertical")}
                                                </option>
                                            ) : null}
                                            {supportsWordTiming ? (
                                                <option value="wordsPerLine">
                                                    {t("Words per line")}
                                                </option>
                                            ) : null}
                                        </select>
                                    </label>
                                ) : null}

                                {(defaults?.responseFormat || "vtt") ===
                                    "vtt" &&
                                defaults?.timingPreset === "wordsPerLine" ? (
                                    <label className="block space-y-1 text-start">
                                        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                                            {t("Words per line")}
                                        </span>
                                        <input
                                            type="number"
                                            min={1}
                                            max={99}
                                            value={
                                                defaults?.maxWordsPerLine ?? 3
                                            }
                                            onChange={(e) => {
                                                const n = parseInt(
                                                    e.target.value,
                                                    10,
                                                );
                                                onDefaultsChange?.({
                                                    maxWordsPerLine:
                                                        Number.isFinite(n) &&
                                                        n > 0
                                                            ? n
                                                            : 3,
                                                });
                                            }}
                                            className="min-h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                                        />
                                    </label>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {/* Subtle Centered Secondary Entry Actions */}
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                <span>{t("Already have text or subtitles?")}</span>
                <button
                    type="button"
                    onClick={() => onOpenPasteOrUpload?.("upload")}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium text-sky-600 transition-colors hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/50"
                >
                    <FileText className="h-3.5 w-3.5" />
                    {t("Upload SRT / VTT")}
                </button>
                <button
                    type="button"
                    onClick={() => onOpenPasteOrUpload?.("clipboard")}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-medium text-sky-600 transition-colors hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/50"
                >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    {t("Paste transcript")}
                </button>
            </div>

            {/* Recent Transcriptions Strip */}
            {recentTasks.length > 0 ? (
                <section
                    aria-label={t("Recent transcriptions")}
                    className="w-full space-y-3 pt-2"
                >
                    <h3 className="flex items-center justify-center gap-1.5 text-xs font-medium text-gray-400 dark:text-gray-500">
                        <Clock className="h-3.5 w-3.5" />
                        {t("Recent transcriptions")}
                    </h3>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {recentTasks.map((task) => {
                            const taskId = task?._id?.toString?.() || task?._id;
                            const isCompleted = task?.status === "completed";
                            const isRunning =
                                task?.status === "in_progress" ||
                                task?.status === "pending";
                            const isFailed = task?.status === "failed";
                            const label =
                                task?.metadata?.trackName ||
                                deriveMediaDisplayName(
                                    task?.metadata?.url,
                                    t("Transcription"),
                                );
                            const canOpen =
                                isRunning ||
                                (isCompleted &&
                                    (typeof task?.data === "string" ||
                                        task?.metadata?.url));
                            return (
                                <button
                                    key={taskId}
                                    type="button"
                                    disabled={!canOpen}
                                    onClick={() => onOpenRecentTask?.(task)}
                                    className="flex min-h-16 items-center gap-3 rounded-2xl border border-gray-200/70 bg-white/80 p-3 text-start transition-all hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-sm disabled:cursor-default disabled:opacity-65 disabled:hover:translate-y-0 dark:border-gray-800 dark:bg-gray-900/80 dark:hover:border-sky-700"
                                >
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                        {isRunning ? (
                                            <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
                                        ) : isCompleted ? (
                                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                        ) : isFailed ? (
                                            <XCircle className="h-4 w-4 text-red-500" />
                                        ) : (
                                            <FileAudio className="h-4 w-4" />
                                        )}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                        <p className="truncate text-xs font-medium text-gray-900 dark:text-gray-100">
                                            {label}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                                            <span>
                                                {task?.createdAt
                                                    ? dayjs(
                                                          task.createdAt,
                                                      ).format("MMM D, HH:mm")
                                                    : ""}
                                            </span>
                                            {task?.metadata?.modelOption ? (
                                                <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                                    {task.metadata.modelOption}
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
