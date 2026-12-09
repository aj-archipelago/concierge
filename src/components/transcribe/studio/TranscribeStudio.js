"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { History, MessageSquare, RefreshCw } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import PageHeader from "../../../layout/PageHeader";
import { AuthContext, ServerContext } from "../../../App";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import { useAutoTranscribe } from "../../../contexts/AutoTranscribeContext";
import { usePageContext } from "../../../contexts/PageContextProvider";
import { focusChatInput, setChatBoxPosition } from "../../../stores/chatSlice";
import { useRunTask, useTask } from "../../../../app/queries/notifications";
import { isYoutubeUrl } from "../../../utils/urlUtils";
import { getYouTubeTranscriptionAccessErrorMessage } from "../../../utils/transcriptionErrors";
import {
    getAlternateTranscribeModelOption,
    getDefaultTranscribeModelOption,
    supportsSubtitleLayoutTranscribeOption,
    supportsWordTimestampedTranscribeOption,
} from "../transcribeQueries";
import TranscribeErrorBoundary from "../ErrorBoundary";
import StudioDropstage from "./StudioDropstage";
import StudioMediaStage from "./StudioMediaStage";
import StudioTranscriptCanvas from "./StudioTranscriptCanvas";
import StudioActionsSheet from "./StudioActionsSheet";
import {
    buildSmartTrackName,
    buildUniqueTrackName,
    resolveMediaKind,
} from "./studioUtils";
import {
    TRANSCRIBE_CONTEXTUAL_TOOLS,
    buildTranscribePageContext,
    createTranscribeToolHandlers,
} from "./transcribeTools";

const TERMINAL_TASK_STATUSES = new Set([
    "completed",
    "failed",
    "cancelled",
    "abandoned",
]);

function getTextRevisionKey(text = "") {
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) {
        hash = (hash * 31 + text.charCodeAt(i)) | 0;
    }
    return `${text.length}:${hash >>> 0}`;
}

function buildTranscribeTaskPayload({
    url,
    responseFormat = "vtt",
    language = "",
    modelOption,
    timingPreset = "phraseLevel",
    maxWordsPerLine,
    trackName,
    isAlternative = false,
}) {
    const supportsWord = supportsWordTimestampedTranscribeOption(modelOption);
    const supportsLayout = supportsSubtitleLayoutTranscribeOption(modelOption);
    const format = responseFormat === "text" ? "" : responseFormat;

    const payload = {
        type: "transcribe",
        url,
        language,
        responseFormat: format || "text",
        wordTimestamped: false,
        modelOption,
        source: "video_page",
    };

    if (format === "vtt") {
        if (timingPreset === "wordLevel" && supportsWord) {
            payload.wordTimestamped = true;
        } else if (timingPreset === "horizontal" && supportsLayout) {
            payload.wordTimestamped = supportsWord;
            payload.maxLineWidth = 35;
            payload.maxLineCount = 1;
        } else if (timingPreset === "vertical" && supportsLayout) {
            payload.wordTimestamped = supportsWord;
            payload.maxLineWidth = 25;
            payload.maxLineCount = 1;
        } else if (timingPreset === "wordsPerLine" && supportsWord) {
            payload.wordTimestamped = true;
            payload.maxWordsPerLine = maxWordsPerLine || 3;
        }
    }

    if (trackName) payload.trackName = trackName;
    if (isAlternative) payload.isAlternative = true;

    return payload;
}

export default function TranscribeStudio({ onSwitchToClassic }) {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const router = useRouter();
    const { direction = "ltr" } = useContext(LanguageContext) || {};
    const { setPageContext, clearPageContext } = usePageContext();
    const {
        userState,
        debouncedUpdateUserState,
        updateUserStateNow,
        refetchUserState,
    } = useContext(AuthContext) || {};
    const serverContext = useContext(ServerContext) || {};
    const { markAttempted, setIsAutoTranscribing } = useAutoTranscribe();

    const runTask = useRunTask();

    const [videoInformation, setVideoInformation] = useState(
        () => userState?.transcribe?.videoInformation || null,
    );
    const [transcripts, setTranscripts] = useState(
        () => userState?.transcribe?.transcripts || [],
    );
    const [activeTranscript, setActiveTranscript] = useState(
        () => userState?.transcribe?.activeTranscript || 0,
    );
    const [videoLanguages, setVideoLanguages] = useState([]);
    const [activeLanguage, setActiveLanguage] = useState(0);

    const [studioDefaults, setStudioDefaults] = useState(() => ({
        responseFormat:
            userState?.transcribeStudioDefaults?.responseFormat || "vtt",
        language: userState?.transcribeStudioDefaults?.language || "",
        modelOption: userState?.transcribeStudioDefaults?.modelOption || "",
        timingPreset:
            userState?.transcribeStudioDefaults?.timingPreset || "phraseLevel",
        maxWordsPerLine:
            userState?.transcribeStudioDefaults?.maxWordsPerLine || 3,
    }));

    const [currentTime, setCurrentTime] = useState(0);
    const [youtubePlayer, setYoutubePlayer] = useState(null);
    const [isYTPlaying, setIsYTPlaying] = useState(false);
    const [vttSource, setVttSource] = useState(null);

    const [activeSheet, setActiveSheet] = useState(null);
    const [confirmStartOver, setConfirmStartOver] = useState(false);
    const [isVideoExpanded, setIsVideoExpanded] = useState(false);

    // Live task tracking inside the Studio
    const [activeTaskMeta, setActiveTaskMeta] = useState(null); // { id, kind, modelOption, startedAt }
    const [activeTaskElapsed, setActiveTaskElapsed] = useState(0);
    const [failedTaskError, setFailedTaskError] = useState("");
    const [isRetranscribing, setIsRetranscribing] = useState(false);

    // Live captions state (compatible with Classic VideoPage)
    const [liveSessionActive, setLiveSessionActive] = useState(false);
    const [clearedLiveTrackId, setClearedLiveTrackId] = useState(null);
    const [suppressPlayerSubtitleForLive, setSuppressPlayerSubtitleForLive] =
        useState(false);

    const mediaElementRef = useRef(null);
    const transcriptsRef = useRef(transcripts);
    const activeTranscriptRef = useRef(activeTranscript);
    const videoInfoRef = useRef(videoInformation);
    const prevUserStateRef = useRef(null);

    const { data: liveTaskData } = useTask(activeTaskMeta?.id);

    useEffect(() => {
        transcriptsRef.current = transcripts;
    }, [transcripts]);

    useEffect(() => {
        activeTranscriptRef.current = activeTranscript;
    }, [activeTranscript]);

    useEffect(() => {
        videoInfoRef.current = videoInformation;
    }, [videoInformation]);

    const persistTranscribeState = useCallback(
        (updates, { immediate = false } = {}) => {
            const updater = immediate
                ? updateUserStateNow || debouncedUpdateUserState
                : debouncedUpdateUserState;
            if (!updater) return Promise.resolve();
            return updater({
                transcribe: {
                    ...userState?.transcribe,
                    ...updates,
                },
            });
        },
        [userState?.transcribe, debouncedUpdateUserState, updateUserStateNow],
    );

    // Hydrate from shared userState.transcribe (seamlessly synced with Classic!)
    useEffect(() => {
        if (!userState || userState === prevUserStateRef.current) return;
        const incoming = userState.transcribe;
        const prev = prevUserStateRef.current?.transcribe;
        const videoUrlChanged =
            incoming?.videoInformation?.videoUrl !==
            prev?.videoInformation?.videoUrl;
        const videoLangsChanged =
            incoming?.videoInformation?.videoLanguages !==
            prev?.videoInformation?.videoLanguages;

        if (videoUrlChanged) {
            setVideoInformation(incoming?.videoInformation || null);
        }

        if (videoUrlChanged || videoLangsChanged || !prevUserStateRef.current) {
            const nextLangs = Array.isArray(
                incoming?.videoInformation?.videoLanguages,
            )
                ? incoming.videoInformation.videoLanguages
                : incoming?.videoInformation?.videoUrl
                  ? [
                        {
                            code: "original",
                            label: t("Original"),
                            url: incoming.videoInformation.videoUrl,
                        },
                    ]
                  : [];
            setVideoLanguages(nextLangs);
        }

        const incomingTracks = Array.isArray(incoming?.transcripts)
            ? incoming.transcripts
            : [];
        const prevTracks = Array.isArray(prev?.transcripts)
            ? prev.transcripts
            : [];
        if (
            !prevUserStateRef.current ||
            incomingTracks.length !== prevTracks.length ||
            incomingTracks !== prevTracks
        ) {
            setTranscripts(
                incomingTracks.map((track) =>
                    track?.isLive && !liveSessionActive
                        ? {
                              ...track,
                              isLive: false,
                              liveStatus: "interrupted",
                          }
                        : track,
                ),
            );
        }

        if (
            incoming?.activeTranscript !== undefined &&
            incoming.activeTranscript !== prev?.activeTranscript
        ) {
            const clamped =
                incoming.activeTranscript >= 0 &&
                incoming.activeTranscript < incomingTracks.length
                    ? incoming.activeTranscript
                    : 0;
            setActiveTranscript(clamped);
        }

        prevUserStateRef.current = userState;
    }, [userState, liveSessionActive, t]);

    // Tick elapsed clock while a background task is active
    useEffect(() => {
        if (!activeTaskMeta?.startedAt) {
            setActiveTaskElapsed(0);
            return undefined;
        }
        const update = () =>
            setActiveTaskElapsed(
                Math.max(
                    0,
                    Math.floor((Date.now() - activeTaskMeta.startedAt) / 1000),
                ),
            );
        update();
        const timer = setInterval(update, 1000);
        return () => clearInterval(timer);
    }, [activeTaskMeta?.startedAt]);

    // React to live task completion or failure
    useEffect(() => {
        if (
            !activeTaskMeta?.id ||
            !liveTaskData ||
            !TERMINAL_TASK_STATUSES.has(liveTaskData.status)
        ) {
            return;
        }
        if (liveTaskData.status === "completed") {
            setActiveTaskMeta(null);
            setIsRetranscribing(false);
            setIsAutoTranscribing(false);
            setFailedTaskError("");
            refetchUserState?.();
        } else if (liveTaskData.status === "cancelled") {
            setActiveTaskMeta(null);
            setIsRetranscribing(false);
            setIsAutoTranscribing(false);
        } else {
            const rawError = liveTaskData?.statusText || liveTaskData?.error;
            const friendly =
                getYouTubeTranscriptionAccessErrorMessage(rawError, t, {
                    url:
                        liveTaskData?.metadata?.url ||
                        videoInfoRef.current?.videoUrl,
                }) ||
                rawError ||
                t("An error occurred. Please try again.");
            setFailedTaskError(friendly);
            setActiveTaskMeta(null);
            setIsRetranscribing(false);
            setIsAutoTranscribing(false);
        }
    }, [
        activeTaskMeta?.id,
        liveTaskData,
        refetchUserState,
        setIsAutoTranscribing,
        t,
    ]);

    // Subtitle <track> blob URL management
    const activeTrack = transcripts[activeTranscript] || null;
    const isActiveLiveTrack =
        Boolean(activeTrack?.isLive) && activeTrack?.showOnVideo !== false;
    const liveOverlayTrack =
        isActiveLiveTrack && activeTrack?.liveTrackId !== clearedLiveTrackId
            ? activeTrack
            : null;
    const shouldSuppressTrack =
        suppressPlayerSubtitleForLive ||
        isActiveLiveTrack ||
        activeTrack?.liveTrackId === clearedLiveTrackId;
    const playerSubtitleTrack = shouldSuppressTrack ? null : activeTrack;
    const playerSubtitleKey =
        playerSubtitleTrack?.format === "vtt"
            ? `${activeTranscript}:${playerSubtitleTrack.name || ""}:${getTextRevisionKey(playerSubtitleTrack.text)}`
            : null;
    const vttUrl = vttSource?.key === playerSubtitleKey ? vttSource.url : null;

    useEffect(() => {
        if (
            playerSubtitleTrack?.format === "vtt" &&
            playerSubtitleKey &&
            typeof URL?.createObjectURL === "function"
        ) {
            const blob = new Blob([playerSubtitleTrack.text || ""], {
                type: "text/vtt",
            });
            const blobUrl = URL.createObjectURL(blob);
            setVttSource({ key: playerSubtitleKey, url: blobUrl });
            return () => URL.revokeObjectURL?.(blobUrl);
        }
        setVttSource(null);
        return undefined;
    }, [
        playerSubtitleTrack?.format,
        playerSubtitleTrack?.text,
        playerSubtitleKey,
    ]);

    // Seek helper for both direct video/audio and YouTube player
    const handleSeek = useCallback(
        (seconds) => {
            const target = Math.max(0, Number(seconds) || 0);
            if (isYoutubeUrl(videoInfoRef.current?.videoUrl)) {
                try {
                    youtubePlayer?.seekTo?.(target, true);
                } catch {
                    // Ignore YT player errors
                }
            } else if (mediaElementRef.current) {
                mediaElementRef.current.currentTime = target;
            }
            setCurrentTime(target);
        },
        [youtubePlayer],
    );

    // YouTube time polling while playing
    useEffect(() => {
        if (!youtubePlayer) return undefined;
        const onStateChange = (event) => setIsYTPlaying(event.data === 1);
        youtubePlayer.addEventListener?.("onStateChange", onStateChange);
        return () =>
            youtubePlayer.removeEventListener?.("onStateChange", onStateChange);
    }, [youtubePlayer]);

    useEffect(() => {
        if (
            !isYoutubeUrl(videoInformation?.videoUrl) ||
            !youtubePlayer ||
            !isYTPlaying
        ) {
            return undefined;
        }
        const id = setInterval(() => {
            try {
                const ct = youtubePlayer.getCurrentTime?.();
                if (Number.isFinite(ct)) setCurrentTime(ct);
            } catch {
                // Ignore
            }
        }, 250);
        return () => clearInterval(id);
    }, [videoInformation?.videoUrl, youtubePlayer, isYTPlaying]);

    // Studio keyboard shortcuts (K/Space play-pause, J -5s, L +5s)
    useEffect(() => {
        if (!videoInformation?.videoUrl) return undefined;
        const onKeyDown = (event) => {
            const tag = event.target?.tagName;
            if (
                tag === "INPUT" ||
                tag === "TEXTAREA" ||
                tag === "SELECT" ||
                event.target?.isContentEditable ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey
            ) {
                return;
            }
            const el = mediaElementRef.current;
            if (!el) return;
            const key = event.key.toLowerCase();
            if (key === "k" || (event.code === "Space" && tag !== "BUTTON")) {
                event.preventDefault();
                if (el.paused) el.play?.().catch(() => {});
                else el.pause?.();
            } else if (key === "j") {
                event.preventDefault();
                handleSeek(Math.max(0, (el.currentTime || 0) - 5));
            } else if (key === "l") {
                event.preventDefault();
                handleSeek((el.currentTime || 0) + 5);
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [videoInformation?.videoUrl, handleSeek]);

    const handleDefaultsChange = (patch) => {
        setStudioDefaults((prev) => {
            const next = { ...prev, ...patch };
            debouncedUpdateUserState?.({ transcribeStudioDefaults: next });
            return next;
        });
    };

    const queueTranscription = useCallback(
        async ({
            mediaInfo,
            options = {},
            trackName,
            isAlternative = false,
            existingTranscripts,
        }) => {
            const targetUrl =
                mediaInfo?.transcriptionUrl || mediaInfo?.videoUrl;
            if (!targetUrl) return;
            const defaultModel = getDefaultTranscribeModelOption(
                targetUrl,
                serverContext.xaiTranscribeEnabled,
                serverContext.xaiTranscribeDefaultEnabled,
                serverContext.transcribeDefaultModelOption,
            );
            const resolvedModel = isYoutubeUrl(targetUrl)
                ? "Gemini"
                : options.modelOption ||
                  studioDefaults.modelOption ||
                  defaultModel;

            setFailedTaskError("");
            setIsAutoTranscribing(true);

            await persistTranscribeState(
                {
                    url: mediaInfo.videoUrl || targetUrl,
                    videoInformation: mediaInfo,
                    transcripts:
                        existingTranscripts ?? transcriptsRef.current ?? [],
                    activeTranscript: activeTranscriptRef.current ?? 0,
                },
                { immediate: true },
            );

            const effectiveFormat =
                options.responseFormat ?? studioDefaults.responseFormat;
            const effectiveLanguage =
                options.language ?? studioDefaults.language;
            const resolvedTrackName =
                trackName ||
                buildSmartTrackName({
                    existingTracks:
                        existingTranscripts ?? transcriptsRef.current ?? [],
                    responseFormat: effectiveFormat,
                    language: effectiveLanguage,
                    modelOption: resolvedModel,
                    isAlternative,
                });

            try {
                const payload = buildTranscribeTaskPayload({
                    url: targetUrl,
                    responseFormat: effectiveFormat,
                    language: effectiveLanguage,
                    modelOption: resolvedModel,
                    timingPreset:
                        options.timingPreset ?? studioDefaults.timingPreset,
                    maxWordsPerLine:
                        options.maxWordsPerLine ??
                        studioDefaults.maxWordsPerLine,
                    trackName: resolvedTrackName,
                    isAlternative,
                });
                const { taskId } = await runTask.mutateAsync(payload);
                if (taskId) {
                    setActiveTaskMeta({
                        id: taskId,
                        kind: "transcribe",
                        modelOption: resolvedModel,
                        startedAt: Date.now(),
                    });
                } else {
                    setIsAutoTranscribing(false);
                }
            } catch (error) {
                const friendly =
                    getYouTubeTranscriptionAccessErrorMessage(error, t, {
                        url: targetUrl,
                    }) ||
                    error?.message ||
                    t("An error occurred. Please try again.");
                setFailedTaskError(friendly);
                setIsAutoTranscribing(false);
                setIsRetranscribing(false);
            }
        },
        [
            persistTranscribeState,
            runTask,
            serverContext.transcribeDefaultModelOption,
            serverContext.xaiTranscribeDefaultEnabled,
            serverContext.xaiTranscribeEnabled,
            setIsAutoTranscribing,
            studioDefaults,
            t,
        ],
    );

    const handleMediaReady = async (mediaInfo) => {
        markAttempted(mediaInfo.videoUrl);
        setVideoInformation(mediaInfo);
        setTranscripts([]);
        setActiveTranscript(0);
        setCurrentTime(0);
        setVideoLanguages([
            { code: "original", label: t("Original"), url: mediaInfo.videoUrl },
        ]);
        await queueTranscription({
            mediaInfo,
            existingTranscripts: [],
        });
    };

    const handleOpenRecentTask = async (task) => {
        const taskUrl = task?.metadata?.url || "";
        const taskId = task?._id?.toString?.() || task?._id;
        const mediaInfo = taskUrl
            ? {
                  videoUrl: taskUrl,
                  transcriptionUrl: null,
                  displayName: task?.metadata?.trackName || undefined,
              }
            : null;
        if (task?.status === "in_progress" || task?.status === "pending") {
            if (mediaInfo) {
                markAttempted(mediaInfo.videoUrl);
                setVideoInformation(mediaInfo);
                setTranscripts([]);
                setActiveTranscript(0);
            }
            setActiveTaskMeta({
                id: taskId,
                kind: "transcribe",
                modelOption: task?.metadata?.modelOption || "",
                startedAt: task?.createdAt
                    ? new Date(task.createdAt).getTime()
                    : Date.now(),
            });
            return;
        }
        if (task?.status === "completed") {
            const restoredText =
                typeof task?.data === "string" ? task.data : "";
            const isVtt =
                task?.metadata?.responseFormat === "vtt" ||
                restoredText.trim().startsWith("WEBVTT");
            const restoredTrack = restoredText
                ? {
                      name:
                          task?.metadata?.trackName ||
                          buildSmartTrackName({
                              responseFormat: isVtt ? "vtt" : "text",
                              language: task?.metadata?.language || "",
                              modelOption: task?.metadata?.modelOption || "",
                          }),
                      format: isVtt ? "vtt" : "",
                      text: restoredText,
                      sourceLanguage: task?.metadata?.language || undefined,
                      modelOption: task?.metadata?.modelOption || undefined,
                      timestamp:
                          task?.completedAt ||
                          task?.createdAt ||
                          new Date().toISOString(),
                  }
                : null;
            const nextTracks = restoredTrack ? [restoredTrack] : [];
            if (mediaInfo) {
                markAttempted(mediaInfo.videoUrl);
                setVideoInformation(mediaInfo);
            }
            setTranscripts(nextTracks);
            setActiveTranscript(0);
            await persistTranscribeState(
                {
                    url: taskUrl,
                    videoInformation: mediaInfo,
                    transcripts: nextTracks,
                    activeTranscript: 0,
                },
                { immediate: true },
            );
        }
    };

    const handleStartTranslate = async ({ sourceTrack, toLanguage }) => {
        if (!sourceTrack?.text) return;
        setFailedTaskError("");
        try {
            const translationName = buildSmartTrackName({
                existingTracks: transcriptsRef.current || [],
                translationLanguage: toLanguage,
            });
            const { taskId } = await runTask.mutateAsync({
                type: "subtitle-translate",
                text: sourceTrack.text,
                to: toLanguage,
                format: sourceTrack.format,
                name: translationName,
                source: "video_page",
            });
            if (taskId) {
                setActiveTaskMeta({
                    id: taskId,
                    kind: "translate",
                    modelOption: t(toLanguage),
                    startedAt: Date.now(),
                });
            }
        } catch (error) {
            toast.error(
                error?.message || t("An error occurred. Please try again."),
            );
        }
    };

    const handleAddManualTrack = (incoming) => {
        if (!incoming?.text) return;
        const current = transcriptsRef.current || [];
        const uniqueName = buildUniqueTrackName(current, incoming.name);
        const nextTracks = [
            ...current,
            {
                text: incoming.text,
                format: incoming.format || "",
                name: uniqueName,
                timestamp: new Date().toISOString(),
            },
        ];
        const nextIdx = nextTracks.length - 1;
        setTranscripts(nextTracks);
        setActiveTranscript(nextIdx);
        persistTranscribeState({
            videoInformation: videoInfoRef.current,
            transcripts: nextTracks,
            activeTranscript: nextIdx,
        });
    };

    const handleRetranscribeAlternate = async () => {
        const media = videoInfoRef.current;
        if (!media?.videoUrl || isRetranscribing) return;
        const altModel = getAlternateTranscribeModelOption(
            media.transcriptionUrl || media.videoUrl,
            serverContext.transcribeAlternateModelOption,
        );
        const current = transcriptsRef.current?.[activeTranscriptRef.current];
        const nextFormat = current?.format === "vtt" ? "vtt" : "formatted";
        setIsRetranscribing(true);
        await queueTranscription({
            mediaInfo: media,
            options: {
                modelOption: altModel,
                responseFormat: nextFormat,
            },
            trackName: buildSmartTrackName({
                existingTracks: transcriptsRef.current || [],
                responseFormat: nextFormat,
                modelOption: altModel,
                isAlternative: true,
            }),
            isAlternative: true,
        });
    };

    const handleStartOver = async () => {
        setConfirmStartOver(false);
        markAttempted(false);
        setVideoInformation(null);
        setTranscripts([]);
        setActiveTranscript(0);
        setVideoLanguages([]);
        setActiveLanguage(0);
        setCurrentTime(0);
        setActiveTaskMeta(null);
        setFailedTaskError("");
        setIsRetranscribing(false);
        setIsAutoTranscribing(false);
        await persistTranscribeState(
            {
                url: "",
                videoInformation: null,
                transcripts: [],
                videoLanguages: [],
                activeTranscript: 0,
            },
            { immediate: true },
        );
    };

    // Live captions handlers (compatible with RealtimeAudioLiveControls)
    const updateLiveSubtitleTrack = useCallback(
        (track, { activate = false } = {}) => {
            if (!track?.liveTrackId || !videoInfoRef.current?.videoUrl) return;
            const current = transcriptsRef.current || [];
            const existingIdx = current.findIndex(
                (tr) => tr.liveTrackId === track.liveTrackId,
            );
            const nextTrack = {
                ...(existingIdx >= 0 ? current[existingIdx] : {}),
                ...track,
                timestamp:
                    (existingIdx >= 0
                        ? current[existingIdx]?.timestamp
                        : null) ||
                    track.timestamp ||
                    new Date().toISOString(),
            };
            const updated =
                existingIdx >= 0
                    ? current.map((tr, i) =>
                          i === existingIdx ? nextTrack : tr,
                      )
                    : [...current, nextTrack];
            const liveIdx = existingIdx >= 0 ? existingIdx : updated.length - 1;
            transcriptsRef.current = updated;
            setTranscripts(updated);
            if (activate) {
                setClearedLiveTrackId(null);
                setActiveTranscript(liveIdx);
                activeTranscriptRef.current = liveIdx;
            }
            persistTranscribeState({
                videoInformation: videoInfoRef.current,
                transcripts: updated,
                activeTranscript: activate
                    ? liveIdx
                    : activeTranscriptRef.current,
            });
        },
        [persistTranscribeState],
    );

    const selectLiveSubtitleTrack = useCallback(
        (liveTrackId) => {
            const idx = (transcriptsRef.current || []).findIndex(
                (tr) => tr.liveTrackId === liveTrackId,
            );
            if (idx < 0) return;
            setClearedLiveTrackId(null);
            setSuppressPlayerSubtitleForLive(false);
            setActiveTranscript(idx);
            activeTranscriptRef.current = idx;
            persistTranscribeState({ activeTranscript: idx });
        },
        [persistTranscribeState],
    );

    const clearActiveLiveSubtitleTrack = useCallback((liveTrackId) => {
        const active =
            (transcriptsRef.current || [])[activeTranscriptRef.current] || null;
        if (!liveTrackId || active?.liveTrackId !== liveTrackId) return;
        setClearedLiveTrackId(liveTrackId);
        setSuppressPlayerSubtitleForLive(false);
    }, []);

    const handleLiveSessionActiveChange = useCallback((active) => {
        setSuppressPlayerSubtitleForLive(active);
        setLiveSessionActive(active);
    }, []);

    const hasWorkspaceContent = Boolean(
        videoInformation?.videoUrl || transcripts.length > 0 || activeTaskMeta,
    );
    const resolvedMediaKind = resolveMediaKind(
        videoInformation,
        videoInformation?.videoUrl || "",
    );
    const isAudioWorkspace =
        resolvedMediaKind === "audio" || !videoInformation?.videoUrl;

    const handleDetectedMediaKind = useCallback(
        (detectedKind) => {
            if (
                !detectedKind ||
                videoInfoRef.current?.mediaKind === detectedKind
            ) {
                return;
            }
            const nextInfo = {
                ...videoInfoRef.current,
                mediaKind: detectedKind,
            };
            setVideoInformation(nextInfo);
            persistTranscribeState({ videoInformation: nextInfo });
        },
        [persistTranscribeState],
    );

    const handleSelectTrack = useCallback(
        (idx) => {
            setClearedLiveTrackId(null);
            setActiveTranscript(idx);
            activeTranscriptRef.current = idx;
            persistTranscribeState({ activeTranscript: idx });
        },
        [persistTranscribeState],
    );

    const handleRenameTrack = useCallback(
        (idx, name) => {
            const updated = (transcriptsRef.current || []).map((tr, i) =>
                i === idx ? { ...tr, name } : tr,
            );
            transcriptsRef.current = updated;
            setTranscripts(updated);
            persistTranscribeState({
                videoInformation: videoInfoRef.current,
                transcripts: updated,
            });
        },
        [persistTranscribeState],
    );

    const handleUpdateTrackByIndex = useCallback(
        (idx, newText) => {
            const updated = (transcriptsRef.current || []).map((tr, i) =>
                i === idx ? { ...tr, text: newText } : tr,
            );
            transcriptsRef.current = updated;
            setTranscripts(updated);
            persistTranscribeState({
                videoInformation: videoInfoRef.current,
                transcripts: updated,
            });
        },
        [persistTranscribeState],
    );

    const handleCreateTrackFromAgent = useCallback(
        (incoming) => {
            const current = transcriptsRef.current || [];
            const uniqueName = buildUniqueTrackName(current, incoming.name);
            const nextTracks = [
                ...current,
                {
                    text: incoming.text,
                    format: incoming.format || "",
                    name: uniqueName,
                    timestamp: new Date().toISOString(),
                },
            ];
            const nextIdx = nextTracks.length - 1;
            transcriptsRef.current = nextTracks;
            activeTranscriptRef.current = nextIdx;
            setTranscripts(nextTracks);
            setActiveTranscript(nextIdx);
            persistTranscribeState({
                videoInformation: videoInfoRef.current,
                transcripts: nextTracks,
                activeTranscript: nextIdx,
            });
            return nextIdx;
        },
        [persistTranscribeState],
    );

    const handleChatWithTranscript = useCallback(() => {
        if (
            typeof window !== "undefined" &&
            window.matchMedia?.("(max-width: 639px)")?.matches
        ) {
            router.push("/chat");
            return;
        }
        dispatch(setChatBoxPosition({ position: "docked" }));
        dispatch(focusChatInput());
    }, [dispatch, router]);

    // Register full agent visibility & subtitle control tools with PageContextProvider
    const currentTimeRef = useRef(currentTime);
    const resolvedMediaKindRef = useRef(resolvedMediaKind);
    const setPageContextRef = useRef(setPageContext);
    const clearPageContextRef = useRef(clearPageContext);
    const handleSeekRef = useRef(handleSeek);
    const handleSelectTrackRef = useRef(handleSelectTrack);
    const handleRenameTrackRef = useRef(handleRenameTrack);
    const handleUpdateTrackByIndexRef = useRef(handleUpdateTrackByIndex);
    const handleCreateTrackRef = useRef(handleCreateTrackFromAgent);

    useEffect(() => {
        currentTimeRef.current = currentTime;
    }, [currentTime]);
    useEffect(() => {
        resolvedMediaKindRef.current = resolvedMediaKind;
    }, [resolvedMediaKind]);
    useEffect(() => {
        setPageContextRef.current = setPageContext;
        clearPageContextRef.current = clearPageContext;
        handleSeekRef.current = handleSeek;
        handleSelectTrackRef.current = handleSelectTrack;
        handleRenameTrackRef.current = handleRenameTrack;
        handleUpdateTrackByIndexRef.current = handleUpdateTrackByIndex;
        handleCreateTrackRef.current = handleCreateTrackFromAgent;
    });

    useEffect(() => {
        if (!hasWorkspaceContent) {
            clearPageContextRef.current?.("transcribe-studio");
            return;
        }

        const getState = () => ({
            videoInformation: videoInfoRef.current,
            transcripts: transcriptsRef.current || [],
            activeTranscript: activeTranscriptRef.current || 0,
            currentTime: currentTimeRef.current || 0,
            mediaKind: resolvedMediaKindRef.current || "video",
        });

        const handlers = createTranscribeToolHandlers({
            getState,
            onUpdateTrackByIndex: (idx, text) =>
                handleUpdateTrackByIndexRef.current?.(idx, text),
            onSelectTrack: (idx) => handleSelectTrackRef.current?.(idx),
            onRenameTrack: (idx, name) =>
                handleRenameTrackRef.current?.(idx, name),
            onCreateTrack: (track) => handleCreateTrackRef.current?.(track),
            onSeek: (sec) => handleSeekRef.current?.(sec),
        });

        const contextGetter = () => buildTranscribePageContext(getState());

        setPageContextRef.current?.(
            TRANSCRIBE_CONTEXTUAL_TOOLS,
            null,
            handlers,
            contextGetter,
            "transcribe-studio",
        );

        return () => {
            clearPageContextRef.current?.("transcribe-studio");
        };
    }, [hasWorkspaceContent]);

    const alternateModelLabel = getAlternateTranscribeModelOption(
        videoInformation?.transcriptionUrl || videoInformation?.videoUrl || "",
        serverContext.transcribeAlternateModelOption,
    );

    const combinedActiveTask = activeTaskMeta
        ? {
              ...activeTaskMeta,
              progress: liveTaskData?.progress || 0,
              status: liveTaskData?.status || "in_progress",
          }
        : null;

    const mediaStageElement = (
        <StudioMediaStage
            layoutMode={isAudioWorkspace ? "audio" : "video"}
            isVideoExpanded={!isAudioWorkspace && isVideoExpanded}
            onToggleVideoExpanded={() => setIsVideoExpanded((v) => !v)}
            mediaElementRef={mediaElementRef}
            videoInformation={videoInformation}
            videoLanguages={videoLanguages}
            activeLanguage={activeLanguage}
            onSelectVideoLanguage={setActiveLanguage}
            onDetectedMediaKind={handleDetectedMediaKind}
            setYoutubePlayer={setYoutubePlayer}
            currentTime={currentTime}
            onTimeUpdate={setCurrentTime}
            onSeek={handleSeek}
            vttUrl={vttUrl}
            vttKey={playerSubtitleKey}
            activeSubtitleTrack={playerSubtitleTrack}
            liveOverlayTrack={liveOverlayTrack}
            realtimeAudio={serverContext.realtimeAudio}
            onLiveTrackUpdate={updateLiveSubtitleTrack}
            onSelectLiveTrack={selectLiveSubtitleTrack}
            onClearLiveTrack={clearActiveLiveSubtitleTrack}
            onLiveSessionActiveChange={handleLiveSessionActiveChange}
            activeLiveTrackId={activeTrack?.liveTrackId}
            activeLiveTrackRole={activeTrack?.liveRole}
            liveSessionActive={liveSessionActive}
            activeTask={combinedActiveTask}
            activeTaskElapsed={activeTaskElapsed}
            failedTaskError={failedTaskError}
            onDismissFailedTask={() => setFailedTaskError("")}
            onRetryAlternateModel={handleRetranscribeAlternate}
            alternateModelLabel={alternateModelLabel}
            onOpenTranslate={() => setActiveSheet("translate")}
            onOpenAddTrack={() => setActiveSheet("add-track")}
            onOpenTaxonomy={() => setActiveSheet("taxonomy")}
            onOpenDubbing={() => setActiveSheet("dubbing")}
            onReplaceMedia={() => setActiveSheet("replace-media")}
            hasTranscripts={transcripts.length > 0}
        />
    );

    const transcriptCanvasElement = (
        <StudioTranscriptCanvas
            transcripts={transcripts}
            activeIndex={activeTranscript}
            onSelectTrack={handleSelectTrack}
            onRenameTrack={handleRenameTrack}
            onDeleteTrack={(idx) => {
                if (transcripts[idx]?.isLive) return;
                const updated = transcripts.filter((_, i) => i !== idx);
                const nextIdx = Math.max(
                    0,
                    Math.min(idx - 1, updated.length - 1),
                );
                setTranscripts(updated);
                setActiveTranscript(nextIdx);
                persistTranscribeState({
                    videoInformation: videoInfoRef.current,
                    transcripts: updated,
                    activeTranscript: nextIdx,
                });
            }}
            onUpdateTrackText={(newText) =>
                handleUpdateTrackByIndex(activeTranscript, newText)
            }
            onSeek={handleSeek}
            currentTime={currentTime}
            onOpenAddTrack={() => setActiveSheet("add-track")}
            onRetranscribeAlternate={handleRetranscribeAlternate}
            alternateModelLabel={alternateModelLabel}
            isRetranscribing={isRetranscribing}
            isAutoTranscribing={Boolean(activeTaskMeta?.kind === "transcribe")}
            mediaUrl={videoInformation?.videoUrl || ""}
            expandedHeight
            compactHeight={!isAudioWorkspace && isVideoExpanded}
        />
    );

    return (
        <TranscribeErrorBoundary>
            <div dir={direction} data-testid="transcribe-studio-root">
                <PageHeader
                    title={t("Transcribe Studio")}
                    description={
                        !hasWorkspaceContent
                            ? t(
                                  "Transcribe, review, and translate audio and video.",
                              )
                            : undefined
                    }
                >
                    {hasWorkspaceContent ? (
                        <>
                            <button
                                type="button"
                                data-testid="studio-chat-button"
                                onClick={handleChatWithTranscript}
                                title={t("Chat with transcript")}
                                aria-label={t("Chat with transcript")}
                                className="inline-flex h-9 min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-sky-600 px-3 text-xs font-medium text-white shadow-xs transition-colors hover:bg-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                            >
                                <MessageSquare
                                    className="h-4 w-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="hidden sm:inline">
                                    {t("Chat with transcript")}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setConfirmStartOver(true)}
                                title={t("Start over")}
                                aria-label={t("Start over")}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                            >
                                <RefreshCw
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                            </button>
                        </>
                    ) : null}
                    {onSwitchToClassic ? (
                        <button
                            type="button"
                            onClick={onSwitchToClassic}
                            title={t("Classic view")}
                            aria-label={t("Classic view")}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                        >
                            <History className="h-4 w-4" aria-hidden="true" />
                        </button>
                    ) : null}
                </PageHeader>

                {!hasWorkspaceContent ? (
                    <StudioDropstage
                        defaults={studioDefaults}
                        onDefaultsChange={handleDefaultsChange}
                        onMediaReady={handleMediaReady}
                        onOpenPasteOrUpload={(mode) => setActiveSheet(mode)}
                        onOpenRecentTask={handleOpenRecentTask}
                    />
                ) : isAudioWorkspace ? (
                    <div
                        data-testid="studio-audio-layout"
                        className="mx-auto max-w-5xl space-y-4 pb-8"
                    >
                        <div className="sticky top-2 z-20">
                            {mediaStageElement}
                        </div>
                        {transcriptCanvasElement}
                    </div>
                ) : (
                    <div
                        data-testid="studio-video-layout"
                        className="mx-auto max-w-5xl space-y-4 pb-8"
                    >
                        <div
                            className={
                                isVideoExpanded ? "" : "sticky top-2 z-20"
                            }
                        >
                            {mediaStageElement}
                        </div>
                        {transcriptCanvasElement}
                    </div>
                )}

                <StudioActionsSheet
                    activeSheet={activeSheet}
                    onClose={() => setActiveSheet(null)}
                    videoUrl={
                        videoInformation?.transcriptionUrl ||
                        videoInformation?.videoUrl ||
                        ""
                    }
                    transcripts={transcripts}
                    activeTranscriptIndex={activeTranscript}
                    defaults={studioDefaults}
                    onStartTranscribe={(opts) => {
                        handleDefaultsChange(opts);
                        return queueTranscription({
                            mediaInfo: videoInfoRef.current,
                            options: opts,
                        });
                    }}
                    onStartTranslate={handleStartTranslate}
                    onAddManualTrack={handleAddManualTrack}
                    onReplaceMediaSelected={(nextMedia) => {
                        setVideoInformation(nextMedia);
                        persistTranscribeState(
                            {
                                url: nextMedia?.videoUrl || "",
                                videoInformation: nextMedia,
                            },
                            { immediate: true },
                        );
                    }}
                />

                {/* Clean Start-Over Confirmation Dialog */}
                <Dialog
                    open={confirmStartOver}
                    onOpenChange={setConfirmStartOver}
                >
                    <DialogContent
                        dir={direction}
                        className="w-[calc(100vw-1rem)] sm:max-w-md"
                    >
                        <DialogHeader>
                            <DialogTitle className="text-start">
                                {t("Start a fresh transcription?")}
                            </DialogTitle>
                            <DialogDescription className="text-start">
                                {t(
                                    "This clears the current workspace so you can upload or link a new audio or video file. Your saved uploads remain in Files.",
                                )}
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <button
                                type="button"
                                onClick={() => setConfirmStartOver(false)}
                                className="min-h-10 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                                {t("Cancel")}
                            </button>
                            <button
                                type="button"
                                onClick={handleStartOver}
                                className="min-h-10 rounded-xl bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700"
                            >
                                {t("Start over")}
                            </button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </TranscribeErrorBoundary>
    );
}
