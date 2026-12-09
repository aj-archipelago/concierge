"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    AlertTriangle,
    AudioLines,
    Check,
    Copy,
    Download,
    Languages,
    Maximize2,
    Minimize2,
    MoreHorizontal,
    Pause,
    Play,
    Plus,
    Radio,
    RefreshCw,
    RotateCcw,
    RotateCw,
    Sparkles,
    Tag,
    Upload,
    Volume2,
    X,
} from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import { getYoutubeVideoId, isYoutubeUrl } from "../../../utils/urlUtils";
import { getMediaPlaybackUrl } from "../../../utils/fileDownloadUtils";
import { getLiveOverlayTextAtTime } from "../VideoPage";
import RealtimeAudioLiveControls from "../RealtimeAudioLiveControls";
import StudioWaveformScrubber from "./StudioWaveformScrubber";
import {
    PLAYBACK_RATES,
    deriveMediaDisplayName,
    formatClockTime,
    resolveMediaKind,
    sanitizeSafeMediaUrl,
} from "./studioUtils";

export default function StudioMediaStage({
    layoutMode = "video", // "audio" | "video"
    isVideoExpanded = false,
    onToggleVideoExpanded,
    mediaElementRef,
    videoInformation,
    videoLanguages = [],
    activeLanguage = 0,
    onSelectVideoLanguage,
    onDetectedMediaKind,
    setYoutubePlayer,
    currentTime = 0,
    onTimeUpdate,
    onSeek,
    vttUrl,
    vttKey,
    activeSubtitleTrack,
    liveOverlayTrack,
    realtimeAudio,
    onLiveTrackUpdate,
    onSelectLiveTrack,
    onClearLiveTrack,
    onLiveSessionActiveChange,
    activeLiveTrackId,
    activeLiveTrackRole,
    liveSessionActive,
    activeTask,
    activeTaskElapsed = 0,
    failedTaskError,
    onDismissFailedTask,
    onRetryAlternateModel,
    alternateModelLabel,
    onOpenTranslate,
    onOpenAddTrack,
    onOpenTaxonomy,
    onOpenDubbing,
    onReplaceMedia,
    hasTranscripts,
}) {
    const { t } = useTranslation();
    const { direction = "ltr", language = "en" } =
        useContext(LanguageContext) || {};
    const fallbackRef = useRef(null);
    const mediaRef = mediaElementRef || fallbackRef;

    const rawVideoUrl = sanitizeSafeMediaUrl(
        videoLanguages[activeLanguage]?.url || videoInformation?.videoUrl || "",
    );
    const isYouTube = isYoutubeUrl(rawVideoUrl);
    const playbackUrl = sanitizeSafeMediaUrl(
        isYouTube ? rawVideoUrl : getMediaPlaybackUrl(rawVideoUrl),
    );

    const isAudio =
        !isYouTube &&
        (layoutMode === "audio" ||
            resolveMediaKind(videoInformation, rawVideoUrl) === "audio");

    const [mediaError, setMediaError] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [copiedUrl, setCopiedUrl] = useState(false);
    const [showLiveControls, setShowLiveControls] = useState(false);

    const displayName =
        videoInformation?.displayName ||
        deriveMediaDisplayName(rawVideoUrl, t("Media"));
    const liveOverlayText = getLiveOverlayTextAtTime(
        liveOverlayTrack,
        currentTime,
    );

    useEffect(() => {
        setMediaError(false);
        setIsPlaying(false);
        setDuration(0);
    }, [rawVideoUrl]);

    useEffect(() => {
        if (!rawVideoUrl || !isYouTube) return undefined;

        if (!document.getElementById("youtube-iframe-api")) {
            const tag = document.createElement("script");
            tag.id = "youtube-iframe-api";
            tag.src = "https://www.youtube.com/iframe_api";
            const firstScriptTag = document.getElementsByTagName("script")[0];
            firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
        }

        let attempts = 0;
        const maxAttempts = 40;
        const initPlayer = () => {
            if (!window.YT?.Player) return;
            new window.YT.Player("studio-ytplayer", {
                videoId: getYoutubeVideoId(rawVideoUrl),
                width: 800,
                height: 450,
                events: {
                    onReady: (event) => setYoutubePlayer?.(event.target),
                    onError: () => setMediaError(true),
                },
            });
        };

        const poll = setInterval(() => {
            if (window.YT && window.YT.loaded) {
                clearInterval(poll);
                initPlayer();
            } else if (attempts >= maxAttempts) {
                clearInterval(poll);
            }
            attempts += 1;
        }, 250);

        return () => {
            clearInterval(poll);
            setYoutubePlayer?.(null);
        };
    }, [rawVideoUrl, isYouTube, setYoutubePlayer]);

    const togglePlay = () => {
        const el = mediaRef.current;
        if (!el) return;
        if (el.paused) {
            el.play?.().catch(() => {});
        } else {
            el.pause?.();
        }
    };

    const jumpBy = (deltaSeconds) => {
        const next = Math.max(
            0,
            Math.min(
                duration || Infinity,
                (mediaRef.current?.currentTime ?? currentTime) + deltaSeconds,
            ),
        );
        onSeek?.(next);
    };

    const cyclePlaybackRate = () => {
        const idx = PLAYBACK_RATES.indexOf(playbackRate);
        const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
        setPlaybackRate(nextRate);
        if (mediaRef.current) {
            mediaRef.current.playbackRate = nextRate;
        }
    };

    const handleCopyUrl = async () => {
        if (!rawVideoUrl) return;
        try {
            await navigator.clipboard.writeText(rawVideoUrl);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 1800);
        } catch {
            // Clipboard unavailable
        }
    };

    const liveDisabledReason = isYouTube
        ? t("Live capture needs a direct audio or video file.")
        : mediaError
          ? t("Video Unavailable")
          : null;

    const isTaskRunning = Boolean(activeTask);
    const taskProgress = Math.min(
        98,
        Math.max(8, Math.round(Number(activeTask?.progress || 0) * 100) || 12),
    );
    const taskHeadline =
        activeTask?.kind === "translate"
            ? t("Translating subtitles...")
            : activeTask?.stage === "formatting"
              ? t("Formatting transcript...")
              : t("Transcribing your media...");

    const moreMenuButton = (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    aria-label={t("More media tools")}
                    title={t("More media tools")}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200/80 bg-white text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
                >
                    <MoreHorizontal className="h-4 w-4" />
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
                {hasTranscripts ? (
                    <DropdownMenuItem
                        onClick={onOpenTaxonomy}
                        className="gap-2 text-xs"
                    >
                        <Tag className="h-3.5 w-3.5" />
                        {t("Hashtags and Topics")}
                    </DropdownMenuItem>
                ) : null}
                {rawVideoUrl && !isAudio && !isYouTube ? (
                    <DropdownMenuItem
                        disabled={liveSessionActive}
                        onClick={onOpenDubbing}
                        className="gap-2 text-xs"
                    >
                        <Volume2 className="h-3.5 w-3.5" />
                        {t("Add audio track")}
                    </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                    onClick={onReplaceMedia}
                    className="gap-2 text-xs"
                >
                    <Upload className="h-3.5 w-3.5" />
                    {t("Replace media")}
                </DropdownMenuItem>
                {rawVideoUrl ? (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onClick={handleCopyUrl}
                            className="gap-2 text-xs"
                        >
                            {copiedUrl ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                                <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedUrl ? t("Copied") : t("Copy media URL")}
                        </DropdownMenuItem>
                        {!isYouTube ? (
                            <DropdownMenuItem asChild className="text-xs">
                                <a
                                    href={rawVideoUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    download={displayName}
                                    className="flex items-center gap-2"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    {t("Download media")}
                                </a>
                            </DropdownMenuItem>
                        ) : null}
                    </>
                ) : null}
            </DropdownMenuContent>
        </DropdownMenu>
    );

    const actionButtons = (
        <div className="flex flex-wrap items-center gap-1.5">
            {hasTranscripts ? (
                <button
                    type="button"
                    onClick={onOpenTranslate}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sky-600 px-3 text-xs font-medium text-white shadow-xs transition-colors hover:bg-sky-700"
                >
                    <Languages className="h-3.5 w-3.5" />
                    {t("Translate")}
                </button>
            ) : null}

            <button
                type="button"
                onClick={onOpenAddTrack}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50/50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-sky-700"
            >
                <Plus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                {hasTranscripts
                    ? t("New version")
                    : t("Transcribe or add track")}
            </button>

            {realtimeAudio?.enabled && rawVideoUrl && !isYouTube ? (
                <button
                    type="button"
                    onClick={() => setShowLiveControls((v) => !v)}
                    aria-expanded={showLiveControls}
                    className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                        liveSessionActive || showLiveControls
                            ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                            : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
                    )}
                >
                    <Radio className="h-3.5 w-3.5" />
                    {t("Live")}
                </button>
            ) : null}

            {moreMenuButton}
        </div>
    );

    return (
        <div
            dir={direction}
            data-testid="transcribe-studio-media"
            className="flex flex-col gap-3"
        >
            {/* Adaptive Media Stage */}
            {rawVideoUrl ? (
                mediaError ? (
                    <div className="flex flex-col items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-6 text-center dark:border-amber-800/60 dark:bg-amber-950/30">
                        <div className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            {t("Video Unavailable")}
                        </div>
                        <p className="max-w-md text-xs text-amber-900/80 dark:text-amber-200/80">
                            {t(
                                "The media link could not be played. It may have expired or blocked browser playback.",
                            )}
                        </p>
                        <button
                            type="button"
                            onClick={onReplaceMedia}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700"
                        >
                            <Upload className="h-3.5 w-3.5" />
                            {t("Replace media")}
                        </button>
                    </div>
                ) : isAudio ? (
                    /* Dedicated Full-Width Sleek Audio Studio Dock */
                    <div
                        data-testid="studio-audio-stage"
                        className="rounded-2xl border border-gray-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-gray-800 dark:bg-gray-900/95 sm:px-5"
                    >
                        <audio
                            ref={mediaRef}
                            src={playbackUrl}
                            preload="metadata"
                            onLoadedMetadata={() =>
                                setDuration(mediaRef.current?.duration || 0)
                            }
                            onPlay={() => setIsPlaying(true)}
                            onPause={() => setIsPlaying(false)}
                            onEnded={() => setIsPlaying(false)}
                            onError={() => setMediaError(true)}
                            onTimeUpdate={() =>
                                onTimeUpdate?.(
                                    mediaRef.current?.currentTime || 0,
                                )
                            }
                            className="hidden"
                        />

                        <div className="space-y-3">
                            {/* Top Row: File Identity + Actions */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800/70">
                                        <AudioLines className="h-4 w-4" />
                                    </span>
                                    <div className="min-w-0 text-start">
                                        <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                                            {displayName}
                                        </p>
                                        <p className="text-[11px] text-gray-400 dark:text-gray-500">
                                            {t("Audio File")}
                                        </p>
                                    </div>
                                </div>
                                {actionButtons}
                            </div>

                            {/* Interactive Waveform & Transport Row */}
                            <div className="flex flex-col gap-3 rounded-xl bg-gray-50/90 px-3 py-2.5 dark:bg-gray-800/60 sm:flex-row sm:items-center">
                                <div className="flex shrink-0 items-center justify-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => jumpBy(-5)}
                                        aria-label={t("Back 5 seconds")}
                                        title={t("Back 5 seconds (J)")}
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
                                    >
                                        <RotateCcw className="h-4 w-4" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={togglePlay}
                                        aria-label={
                                            isPlaying ? t("Pause") : t("Play")
                                        }
                                        title={t("Play / Pause (K)")}
                                        className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm transition-transform hover:scale-105 hover:bg-sky-700"
                                    >
                                        {isPlaying ? (
                                            <Pause className="h-5 w-5" />
                                        ) : (
                                            <Play className="ms-0.5 h-5 w-5" />
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => jumpBy(5)}
                                        aria-label={t("Forward 5 seconds")}
                                        title={t("Forward 5 seconds (L)")}
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
                                    >
                                        <RotateCw className="h-4 w-4" />
                                    </button>
                                </div>

                                <div className="min-w-0 flex-1">
                                    <StudioWaveformScrubber
                                        seed={rawVideoUrl || displayName}
                                        currentTime={currentTime}
                                        duration={duration}
                                        isPlaying={isPlaying}
                                        onSeek={onSeek}
                                    />
                                </div>

                                <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
                                    <span
                                        dir="ltr"
                                        className="font-mono text-xs tabular-nums text-gray-600 dark:text-gray-300"
                                    >
                                        {formatClockTime(currentTime)}
                                        {duration > 0
                                            ? ` / ${formatClockTime(duration)}`
                                            : ""}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={cyclePlaybackRate}
                                        aria-label={t("Playback speed")}
                                        className="inline-flex min-h-8 items-center rounded-full border border-gray-200 bg-white px-2.5 font-mono text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-700"
                                    >
                                        {playbackRate}×
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* Unified Cinema Video / YouTube Dock (compact split or expanded full-width theater) */
                    <div
                        data-testid="studio-video-stage"
                        data-expanded={isVideoExpanded ? "true" : "false"}
                        className="overflow-hidden rounded-2xl border border-gray-200/80 bg-white/95 shadow-sm backdrop-blur-md dark:border-gray-800 dark:bg-gray-900/95"
                    >
                        <div
                            className={cn(
                                isVideoExpanded
                                    ? "flex flex-col"
                                    : "grid grid-cols-1 md:grid-cols-[270px_1fr]",
                            )}
                        >
                            {isYouTube ? (
                                <div
                                    className={cn(
                                        "relative aspect-video w-full bg-black",
                                        isVideoExpanded
                                            ? "max-h-[50vh]"
                                            : "md:aspect-auto md:min-h-[152px]",
                                    )}
                                >
                                    <div
                                        id="studio-ytplayer"
                                        className="h-full w-full"
                                        title={t("YouTube video player")}
                                    />
                                </div>
                            ) : (
                                <div className="relative flex items-center justify-center bg-black">
                                    <video
                                        ref={mediaRef}
                                        src={playbackUrl}
                                        controls
                                        controlsList="nodownload"
                                        onLoadedMetadata={() => {
                                            const el = mediaRef.current;
                                            if (!el) return;
                                            setDuration(el.duration || 0);
                                            if (el.videoHeight === 0) {
                                                onDetectedMediaKind?.("audio");
                                            }
                                        }}
                                        onLoadedData={() => {
                                            const el = mediaRef.current;
                                            if (!el) return;
                                            setDuration(el.duration || 0);
                                            if (el.videoHeight === 0) {
                                                onDetectedMediaKind?.("audio");
                                            }
                                        }}
                                        onPlay={() => setIsPlaying(true)}
                                        onPause={() => setIsPlaying(false)}
                                        onEnded={() => setIsPlaying(false)}
                                        onError={() => setMediaError(true)}
                                        onTimeUpdate={() =>
                                            onTimeUpdate?.(
                                                mediaRef.current?.currentTime ||
                                                    0,
                                            )
                                        }
                                        className={cn(
                                            "w-full bg-black object-contain transition-all",
                                            isVideoExpanded
                                                ? "aspect-video max-h-[50vh]"
                                                : "max-h-[180px]",
                                        )}
                                    >
                                        {vttUrl ? (
                                            <track
                                                key={vttKey}
                                                kind="subtitles"
                                                src={vttUrl}
                                                srcLang={
                                                    activeSubtitleTrack?.targetLanguage ||
                                                    activeSubtitleTrack?.sourceLanguage ||
                                                    "en"
                                                }
                                                label={
                                                    activeSubtitleTrack?.name ||
                                                    t("Subtitles")
                                                }
                                                default
                                            />
                                        ) : null}
                                    </video>
                                    {liveOverlayText ? (
                                        <div className="pointer-events-none absolute inset-x-3 bottom-10 flex justify-center">
                                            <div className="max-w-[92%] rounded-lg bg-black/80 px-2.5 py-1.5 text-center text-xs leading-snug text-white shadow-lg">
                                                <div className="mb-0.5 inline-flex items-center gap-1 rounded bg-red-600/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                                    {t("Live")}
                                                </div>
                                                <div className="line-clamp-2">
                                                    {liveOverlayText}
                                                </div>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            )}

                            {/* Controls & Actions Panel (beside video when compact, sleek bar below when expanded) */}
                            <div
                                className={cn(
                                    "flex min-w-0 justify-between gap-3 p-3.5 sm:px-4",
                                    isVideoExpanded
                                        ? "flex-col border-t border-gray-100 dark:border-gray-800 sm:flex-row sm:items-center"
                                        : "flex-col",
                                )}
                            >
                                <div className="flex min-w-0 items-start justify-between gap-2">
                                    <div className="min-w-0 text-start">
                                        <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                                            {displayName}
                                        </p>
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                            <span
                                                dir="ltr"
                                                className="font-mono tabular-nums"
                                            >
                                                {formatClockTime(currentTime)}
                                                {duration > 0
                                                    ? ` / ${formatClockTime(duration)}`
                                                    : ""}
                                            </span>
                                            {!isYouTube ? (
                                                <div className="inline-flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            jumpBy(-5)
                                                        }
                                                        aria-label={t(
                                                            "Back 5 seconds",
                                                        )}
                                                        title={t(
                                                            "Back 5 seconds (J)",
                                                        )}
                                                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                                                    >
                                                        <RotateCcw className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            jumpBy(5)
                                                        }
                                                        aria-label={t(
                                                            "Forward 5 seconds",
                                                        )}
                                                        title={t(
                                                            "Forward 5 seconds (L)",
                                                        )}
                                                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                                                    >
                                                        <RotateCw className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={
                                                            cyclePlaybackRate
                                                        }
                                                        aria-label={t(
                                                            "Playback speed",
                                                        )}
                                                        className="inline-flex h-6 items-center rounded-full border border-gray-200 bg-gray-50 px-2 font-mono text-[11px] font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                                                    >
                                                        {playbackRate}×
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>
                                    {!isVideoExpanded ? (
                                        <div className="flex shrink-0 items-center gap-1">
                                            {onToggleVideoExpanded ? (
                                                <button
                                                    type="button"
                                                    data-testid="studio-video-expand-toggle"
                                                    onClick={
                                                        onToggleVideoExpanded
                                                    }
                                                    aria-label={t(
                                                        "Expand video",
                                                    )}
                                                    title={t("Expand video")}
                                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200/80 bg-white text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
                                                >
                                                    <Maximize2 className="h-3.5 w-3.5" />
                                                </button>
                                            ) : null}
                                            {moreMenuButton}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                    {hasTranscripts ? (
                                        <button
                                            type="button"
                                            onClick={onOpenTranslate}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sky-600 px-3 text-xs font-medium text-white shadow-xs transition-colors hover:bg-sky-700"
                                        >
                                            <Languages className="h-3.5 w-3.5" />
                                            {t("Translate")}
                                        </button>
                                    ) : null}

                                    <button
                                        type="button"
                                        onClick={onOpenAddTrack}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:border-sky-300 hover:bg-sky-50/50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-sky-700"
                                    >
                                        <Plus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                                        {hasTranscripts
                                            ? t("New version")
                                            : t("Transcribe or add track")}
                                    </button>

                                    {realtimeAudio?.enabled &&
                                    rawVideoUrl &&
                                    !isYouTube ? (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setShowLiveControls((v) => !v)
                                            }
                                            aria-expanded={showLiveControls}
                                            className={cn(
                                                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                                                liveSessionActive ||
                                                    showLiveControls
                                                    ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                                                    : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
                                            )}
                                        >
                                            <Radio className="h-3.5 w-3.5" />
                                            {t("Live")}
                                        </button>
                                    ) : null}

                                    {isVideoExpanded ? (
                                        <>
                                            {onToggleVideoExpanded ? (
                                                <button
                                                    type="button"
                                                    data-testid="studio-video-expand-toggle"
                                                    onClick={
                                                        onToggleVideoExpanded
                                                    }
                                                    aria-label={t(
                                                        "Compact video",
                                                    )}
                                                    title={t("Compact video")}
                                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200/80 bg-white text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:border-gray-700/80 dark:bg-gray-800/80 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
                                                >
                                                    <Minimize2 className="h-3.5 w-3.5" />
                                                </button>
                                            ) : null}
                                            {moreMenuButton}
                                        </>
                                    ) : null}
                                </div>
                            </div>
                        </div>

                        {videoLanguages.length > 1 && !isYouTube ? (
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-gray-100 px-3.5 py-2 dark:border-gray-800">
                                <Volume2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                                {videoLanguages.map((lang, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        disabled={liveSessionActive}
                                        onClick={() =>
                                            onSelectVideoLanguage?.(idx)
                                        }
                                        className={cn(
                                            "min-h-7 rounded-full px-2.5 text-xs font-medium transition-colors",
                                            activeLanguage === idx
                                                ? "bg-sky-600 text-white"
                                                : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300",
                                        )}
                                    >
                                        {lang.label ||
                                            new Intl.DisplayNames([language], {
                                                type: "language",
                                            }).of(lang.code || "en")}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                    </div>
                )
            ) : (
                /* Transcript-only slim top bar */
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200/80 bg-white/90 px-4 py-3 shadow-sm dark:border-gray-800 dark:bg-gray-900/90">
                    <div className="flex items-center gap-2.5 text-start">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            <AudioLines className="h-4 w-4" />
                        </span>
                        <div>
                            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                {t("No media attached")}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {t(
                                    "Attach a video or audio file to preview synced subtitles.",
                                )}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {actionButtons}
                        <button
                            type="button"
                            onClick={onReplaceMedia}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                        >
                            <Upload className="h-3.5 w-3.5" />
                            {t("Add media")}
                        </button>
                    </div>
                </div>
            )}

            {/* Slim Luminous Live Processing Strip */}
            {isTaskRunning ? (
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="studio-live-progress"
                    className="rounded-2xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 dark:border-sky-800/60 dark:bg-sky-950/35"
                >
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                            <Sparkles className="h-4 w-4 shrink-0 animate-pulse text-sky-600 dark:text-sky-400 motion-reduce:animate-none" />
                            <div className="min-w-0 text-start">
                                <p className="truncate text-xs font-semibold text-sky-950 dark:text-sky-100">
                                    {taskHeadline}
                                </p>
                                <p className="truncate text-[11px] text-sky-700/80 dark:text-sky-300/80">
                                    {activeTask?.modelOption
                                        ? `${activeTask.modelOption} · ${t("You can keep working while this runs.")}`
                                        : t(
                                              "You can keep working while this runs.",
                                          )}
                                </p>
                            </div>
                        </div>
                        <span
                            dir="ltr"
                            className="shrink-0 rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-xs tabular-nums text-sky-700 ring-1 ring-sky-200 dark:bg-sky-900/50 dark:text-sky-200 dark:ring-sky-800"
                        >
                            {formatClockTime(activeTaskElapsed)}
                        </span>
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-200/70 dark:bg-sky-900/60">
                        <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-500"
                            style={{ width: `${taskProgress}%` }}
                        />
                    </div>
                </div>
            ) : null}

            {/* Calm Inline Error Recovery */}
            {failedTaskError ? (
                <div
                    role="alert"
                    data-testid="studio-error-recovery"
                    className="rounded-2xl border border-red-200 bg-red-50/80 p-4 text-start dark:border-red-900/60 dark:bg-red-950/30"
                >
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                            <div className="space-y-2">
                                <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                                    {t("Transcription couldn't finish")}
                                </p>
                                <p className="text-xs text-red-800/90 dark:text-red-300">
                                    {failedTaskError}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-0.5">
                                    {rawVideoUrl && !isYouTube ? (
                                        <button
                                            type="button"
                                            onClick={onRetryAlternateModel}
                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-red-600 px-3.5 text-xs font-medium text-white hover:bg-red-700"
                                        >
                                            <RefreshCw className="h-3.5 w-3.5" />
                                            {alternateModelLabel
                                                ? t("Try {{model}} instead", {
                                                      model: alternateModelLabel,
                                                  })
                                                : t("Try alternate model")}
                                        </button>
                                    ) : null}
                                    <button
                                        type="button"
                                        onClick={onReplaceMedia}
                                        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-red-200 bg-white px-3.5 text-xs font-medium text-red-800 hover:bg-red-50 dark:border-red-800 dark:bg-gray-900 dark:text-red-200"
                                    >
                                        <Upload className="h-3.5 w-3.5" />
                                        {t("Upload another file")}
                                    </button>
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onDismissFailedTask}
                            aria-label={t("Dismiss")}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/40"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            ) : null}

            {/* Expandable Live Captions & Translation Panel */}
            {showLiveControls && realtimeAudio?.enabled && rawVideoUrl ? (
                <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                    <RealtimeAudioLiveControls
                        mediaElementRef={mediaRef}
                        realtimeAudio={realtimeAudio}
                        disabledReason={liveDisabledReason}
                        onLiveTrackUpdate={onLiveTrackUpdate}
                        onSelectLiveTrack={onSelectLiveTrack}
                        onClearLiveTrack={onClearLiveTrack}
                        onLiveSessionActiveChange={onLiveSessionActiveChange}
                        activeLiveTrackId={activeLiveTrackId}
                        activeLiveTrackRole={activeLiveTrackRole}
                    />
                </div>
            ) : null}
        </div>
    );
}
