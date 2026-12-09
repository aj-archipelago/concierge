"use client";

import { useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { build, parse } from "@aj-archipelago/subvibe";
import {
    ClipboardPaste,
    FileText,
    Languages,
    Loader2,
    Sparkles,
    Upload,
} from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ServerContext } from "../../../App";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import { isYoutubeUrl } from "../../../utils/urlUtils";
import {
    getDefaultTranscribeModelOption,
    supportsSubtitleLayoutTranscribeOption,
    supportsWordTimestampedTranscribeOption,
} from "../transcribeQueries";
import AzureVideoTranslate from "../AzureVideoTranslate";
import TaxonomySelector from "../TaxonomySelector";
import VideoInput from "../VideoInput";
import {
    QUICK_TRANSLATION_LANGUAGES,
    TRANSCRIPTION_LANGUAGES,
    TRANSLATION_LANGUAGES,
    getAvailableTranscribeModels,
} from "./studioUtils";

export default function StudioActionsSheet({
    activeSheet,
    onClose,
    videoUrl = "",
    transcripts = [],
    activeTranscriptIndex = 0,
    defaults = {},
    onStartTranscribe,
    onStartTranslate,
    onAddManualTrack,
    onReplaceMediaSelected,
}) {
    const { t } = useTranslation();
    const { direction = "ltr" } = useContext(LanguageContext) || {};
    const serverContext = useContext(ServerContext) || {};
    const isYouTube = isYoutubeUrl(videoUrl);

    // Translate sheet state
    const [translateFromIdx, setTranslateFromIdx] = useState(
        activeTranscriptIndex,
    );
    const [translateTargetLang, setTranslateTargetLang] = useState("Arabic");
    const [submittingTranslate, setSubmittingTranslate] = useState(false);

    // New track / re-transcribe state
    const defaultModel = getDefaultTranscribeModelOption(
        videoUrl,
        serverContext.xaiTranscribeEnabled,
        serverContext.xaiTranscribeDefaultEnabled,
        serverContext.transcribeDefaultModelOption,
    );
    const [modelOption, setModelOption] = useState(
        defaults?.modelOption || defaultModel,
    );
    const [responseFormat, setResponseFormat] = useState(
        defaults?.responseFormat || "vtt",
    );
    const [timingPreset, setTimingPreset] = useState(
        defaults?.timingPreset || "phraseLevel",
    );
    const [maxWordsPerLine, setMaxWordsPerLine] = useState(
        defaults?.maxWordsPerLine ?? 3,
    );
    const [language, setLanguage] = useState(defaults?.language || "");
    const [submittingTranscribe, setSubmittingTranscribe] = useState(false);

    // Manual subtitle upload / paste state
    const [pasteText, setPasteText] = useState("");
    const [uploadError, setUploadError] = useState("");
    const [replaceUploading, setReplaceUploading] = useState(false);
    const [replaceUrlInput, setReplaceUrlInput] = useState("");
    const subtitleFileInputRef = useRef(null);

    const effectiveModel = isYouTube ? "Gemini" : modelOption || defaultModel;
    const availableModels = getAvailableTranscribeModels(
        serverContext,
        isYouTube,
    );
    const supportsWordTiming =
        supportsWordTimestampedTranscribeOption(effectiveModel);
    const supportsLayout =
        supportsSubtitleLayoutTranscribeOption(effectiveModel);

    const activeTrack =
        transcripts[translateFromIdx] || transcripts[activeTranscriptIndex];

    const handleTranslateSubmit = async () => {
        if (!activeTrack?.text || submittingTranslate) return;
        setSubmittingTranslate(true);
        try {
            await onStartTranslate?.({
                sourceTrack: activeTrack,
                toLanguage: translateTargetLang,
            });
            onClose?.();
        } finally {
            setSubmittingTranslate(false);
        }
    };

    const handleTranscribeSubmit = async () => {
        if (!videoUrl || submittingTranscribe) return;
        setSubmittingTranscribe(true);
        try {
            await onStartTranscribe?.({
                modelOption: effectiveModel,
                responseFormat,
                language,
                timingPreset,
                maxWordsPerLine,
            });
            onClose?.();
        } finally {
            setSubmittingTranscribe(false);
        }
    };

    const handleSubtitleFile = (file) => {
        if (!file) return;
        setUploadError("");
        const ext = (file.name || "").split(".").pop()?.toLowerCase();
        if (!["srt", "vtt", "txt"].includes(ext)) {
            setUploadError(t("Please upload an SRT, VTT, or TXT file."));
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            let text = String(e.target?.result || "");
            let format = "";
            if (ext === "srt" || ext === "vtt") {
                try {
                    const parsed = parse(text);
                    if (ext === "srt") {
                        text = build(parsed.cues, "vtt");
                    }
                    format = "vtt";
                } catch {
                    format = ext === "vtt" ? "vtt" : "";
                }
            }
            onAddManualTrack?.({
                name: file.name,
                text,
                format,
            });
            onClose?.();
        };
        reader.readAsText(file);
    };

    const handlePasteSubmit = () => {
        const trimmed = pasteText.trim();
        if (!trimmed) return;
        let processedText = trimmed;
        let format = "";
        let name = t("Pasted Transcript");
        try {
            const parsed = parse(trimmed);
            if (
                (parsed?.type === "srt" || parsed?.type === "vtt") &&
                parsed?.cues?.length
            ) {
                processedText = build(parsed.cues, "vtt");
                format = "vtt";
                name = t("Pasted Subtitles");
            }
        } catch {
            // Plain text fallback
        }
        onAddManualTrack?.({
            name,
            text: processedText,
            format,
        });
        setPasteText("");
        onClose?.();
    };

    const isAddTrackSheet =
        activeSheet === "add-track" ||
        activeSheet === "upload" ||
        activeSheet === "clipboard";
    const defaultAddTab =
        activeSheet === "upload"
            ? "upload"
            : activeSheet === "clipboard"
              ? "clipboard"
              : videoUrl
                ? "transcribe"
                : "upload";

    return (
        <>
            {/* Translate Track Sheet */}
            <Dialog
                open={activeSheet === "translate"}
                onOpenChange={(open) => {
                    if (!open) onClose?.();
                }}
            >
                <DialogContent
                    dir={direction}
                    className="max-h-[90dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-lg"
                >
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-start">
                            <Languages className="h-5 w-5 text-sky-600 dark:text-sky-400" />
                            {t("Translate track")}
                        </DialogTitle>
                        <DialogDescription className="text-start">
                            {t(
                                "Create a synced translated track while keeping your original intact for side-by-side comparison.",
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4">
                        {transcripts.length > 1 ? (
                            <label className="block space-y-1.5 text-start">
                                <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                    {t("Source track")}
                                </span>
                                <select
                                    value={translateFromIdx}
                                    onChange={(e) =>
                                        setTranslateFromIdx(
                                            parseInt(e.target.value, 10),
                                        )
                                    }
                                    className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                                >
                                    {transcripts.map((tr, idx) => (
                                        <option key={idx} value={idx}>
                                            {tr?.name ||
                                                `Transcript ${idx + 1}`}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        ) : null}

                        <div className="space-y-2 text-start">
                            <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                {t("Quick pick language")}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_TRANSLATION_LANGUAGES.map((lang) => (
                                    <button
                                        key={lang}
                                        type="button"
                                        onClick={() =>
                                            setTranslateTargetLang(lang)
                                        }
                                        className={cn(
                                            "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors",
                                            translateTargetLang === lang
                                                ? "border-sky-600 bg-sky-600 text-white"
                                                : "border-gray-200 bg-gray-50 text-gray-700 hover:border-sky-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200",
                                        )}
                                    >
                                        {t(lang)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <label className="block space-y-1.5 text-start">
                            <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                {t("All languages")}
                            </span>
                            <select
                                value={translateTargetLang}
                                onChange={(e) =>
                                    setTranslateTargetLang(e.target.value)
                                }
                                className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                            >
                                {TRANSLATION_LANGUAGES.map((lang) => (
                                    <option key={lang} value={lang}>
                                        {t(lang)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <div className="flex justify-end gap-2 pt-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="min-h-10 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                                {t("Cancel")}
                            </button>
                            <button
                                type="button"
                                disabled={
                                    !activeTrack?.text || submittingTranslate
                                }
                                onClick={handleTranslateSubmit}
                                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                            >
                                {submittingTranslate ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <Languages className="h-4 w-4" />
                                )}
                                {t("Translate")}
                            </button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Add Track / New Version / Upload SRT / Paste Dialog */}
            <Dialog
                open={isAddTrackSheet}
                onOpenChange={(open) => {
                    if (!open) onClose?.();
                }}
            >
                <DialogContent
                    dir={direction}
                    className="max-h-[90dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-xl"
                >
                    <DialogHeader>
                        <DialogTitle className="text-start">
                            {t("Add subtitles or transcript")}
                        </DialogTitle>
                        <DialogDescription className="text-start">
                            {t(
                                "Run another transcription model or format, upload an SRT/VTT file, or paste existing text.",
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <Tabs
                        key={activeSheet}
                        defaultValue={defaultAddTab}
                        className="w-full"
                    >
                        <TabsList
                            className={cn(
                                "mb-4 grid h-auto w-full",
                                videoUrl ? "grid-cols-3" : "grid-cols-2",
                            )}
                        >
                            {videoUrl ? (
                                <TabsTrigger
                                    value="transcribe"
                                    className="min-h-10 gap-1.5 text-xs"
                                >
                                    <Sparkles className="h-3.5 w-3.5" />
                                    {t("Transcribe")}
                                </TabsTrigger>
                            ) : null}
                            <TabsTrigger
                                value="upload"
                                className="min-h-10 gap-1.5 text-xs"
                            >
                                <FileText className="h-3.5 w-3.5" />
                                {t("Upload SRT / VTT")}
                            </TabsTrigger>
                            <TabsTrigger
                                value="clipboard"
                                className="min-h-10 gap-1.5 text-xs"
                            >
                                <ClipboardPaste className="h-3.5 w-3.5" />
                                {t("Paste")}
                            </TabsTrigger>
                        </TabsList>

                        {videoUrl ? (
                            <TabsContent
                                value="transcribe"
                                className="space-y-4"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <label className="block space-y-1 text-start">
                                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {t("Model")}
                                        </span>
                                        <select
                                            value={effectiveModel}
                                            disabled={isYouTube}
                                            onChange={(e) =>
                                                setModelOption(e.target.value)
                                            }
                                            className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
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

                                    <label className="block space-y-1 text-start">
                                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {t("Output format")}
                                        </span>
                                        <select
                                            value={responseFormat}
                                            onChange={(e) =>
                                                setResponseFormat(
                                                    e.target.value,
                                                )
                                            }
                                            className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                                        >
                                            <option value="vtt">
                                                {t("Subtitles")}
                                            </option>
                                            <option value="formatted">
                                                {t("Formatted Transcript")}
                                            </option>
                                            <option value="text">
                                                {t("Plain Text transcript")}
                                            </option>
                                        </select>
                                    </label>

                                    <label className="block space-y-1 text-start">
                                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {t("Language")}
                                        </span>
                                        <select
                                            value={language}
                                            onChange={(e) =>
                                                setLanguage(e.target.value)
                                            }
                                            className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                                        >
                                            {TRANSCRIPTION_LANGUAGES.map(
                                                (lang) => (
                                                    <option
                                                        key={
                                                            lang.value || "auto"
                                                        }
                                                        value={lang.value}
                                                    >
                                                        {t(lang.label)}
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                    </label>

                                    {responseFormat === "vtt" ? (
                                        <label className="block space-y-1 text-start">
                                            <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                                {t("Subtitle timing")}
                                            </span>
                                            <select
                                                value={timingPreset}
                                                onChange={(e) =>
                                                    setTimingPreset(
                                                        e.target.value,
                                                    )
                                                }
                                                className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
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
                                </div>

                                {responseFormat === "vtt" &&
                                timingPreset === "wordsPerLine" ? (
                                    <label className="block space-y-1 text-start">
                                        <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                                            {t("Words per line")}
                                        </span>
                                        <input
                                            type="number"
                                            min={1}
                                            max={99}
                                            value={maxWordsPerLine}
                                            onChange={(e) => {
                                                const n = parseInt(
                                                    e.target.value,
                                                    10,
                                                );
                                                setMaxWordsPerLine(
                                                    Number.isFinite(n) && n > 0
                                                        ? n
                                                        : 3,
                                                );
                                            }}
                                            className="min-h-10 w-32 rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                                        />
                                    </label>
                                ) : null}

                                <div className="flex justify-end gap-2 pt-2">
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="min-h-10 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                                    >
                                        {t("Cancel")}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={submittingTranscribe}
                                        onClick={handleTranscribeSubmit}
                                        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                                    >
                                        {submittingTranscribe ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Sparkles className="h-4 w-4" />
                                        )}
                                        {t("Transcribe")}
                                    </button>
                                </div>
                            </TabsContent>
                        ) : null}

                        <TabsContent value="upload" className="space-y-3">
                            <div
                                role="button"
                                tabIndex={0}
                                onClick={() =>
                                    subtitleFileInputRef.current?.click()
                                }
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        subtitleFileInputRef.current?.click();
                                    }
                                }}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    handleSubtitleFile(
                                        e.dataTransfer?.files?.[0],
                                    );
                                }}
                                className="flex min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50/70 p-6 text-center transition-colors hover:border-sky-400 dark:border-gray-700 dark:bg-gray-800/40"
                            >
                                <input
                                    ref={subtitleFileInputRef}
                                    type="file"
                                    accept=".srt,.vtt,.txt"
                                    className="hidden"
                                    onChange={(e) => {
                                        handleSubtitleFile(e.target.files?.[0]);
                                        e.target.value = "";
                                    }}
                                />
                                <Upload className="mb-2 h-8 w-8 text-sky-500" />
                                <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                                    {t(
                                        "Drag and drop your subtitle file here or click to browse",
                                    )}
                                </p>
                                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                    {t("Supported formats: SRT, VTT, TXT")}
                                </p>
                            </div>
                            {uploadError ? (
                                <p
                                    role="alert"
                                    className="text-start text-sm text-red-600 dark:text-red-400"
                                >
                                    {uploadError}
                                </p>
                            ) : null}
                        </TabsContent>

                        <TabsContent value="clipboard" className="space-y-3">
                            <textarea
                                rows={7}
                                dir="auto"
                                value={pasteText}
                                onChange={(e) => setPasteText(e.target.value)}
                                placeholder={t(
                                    "Paste plain text, SRT, or VTT subtitles here...",
                                )}
                                className="w-full rounded-xl border border-gray-300 bg-white p-3 text-sm text-gray-900 focus:border-sky-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                            />
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="min-h-10 rounded-xl border border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                                >
                                    {t("Cancel")}
                                </button>
                                <button
                                    type="button"
                                    disabled={!pasteText.trim()}
                                    onClick={handlePasteSubmit}
                                    className="min-h-10 rounded-xl bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                                >
                                    {t("Add Text")}
                                </button>
                            </div>
                        </TabsContent>
                    </Tabs>
                </DialogContent>
            </Dialog>

            {/* Hashtags & Topics */}
            <Dialog
                open={activeSheet === "taxonomy"}
                onOpenChange={(open) => {
                    if (!open) onClose?.();
                }}
            >
                <DialogContent
                    dir={direction}
                    className="max-h-[85dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-3xl"
                >
                    <DialogHeader>
                        <DialogTitle className="text-start">
                            {t("Select Taxonomy")}
                        </DialogTitle>
                        <DialogDescription className="text-start">
                            {t(
                                "Extract categories, topics, tags, and hashtags from your active transcript.",
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    <TaxonomySelector text={activeTrack?.text || ""} />
                </DialogContent>
            </Dialog>

            {/* Azure Audio Dubbing (tucked away cleanly) */}
            <Dialog
                open={activeSheet === "dubbing"}
                onOpenChange={(open) => {
                    if (!open) onClose?.();
                }}
            >
                <DialogContent
                    dir={direction}
                    className="max-h-[85dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-2xl"
                >
                    <DialogHeader>
                        <DialogTitle className="text-start">
                            {t("Add audio track")}
                        </DialogTitle>
                        <DialogDescription className="text-start">
                            {t(
                                "Translate this video into another language using Azure's video translation service.",
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    <AzureVideoTranslate
                        url={videoUrl}
                        onQueued={() => onClose?.()}
                    />
                </DialogContent>
            </Dialog>

            {/* Replace / Attach Media Dialog */}
            <Dialog
                open={activeSheet === "replace-media"}
                onOpenChange={(open) => {
                    if (!open && !replaceUploading) onClose?.();
                }}
            >
                <DialogContent
                    dir={direction}
                    className="max-h-[85dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-2xl"
                >
                    <DialogHeader>
                        <DialogTitle className="text-start">
                            {videoUrl ? t("Replace media") : t("Add media")}
                        </DialogTitle>
                        <DialogDescription className="text-start">
                            {t(
                                "Upload a new audio or video file or enter a public media URL.",
                            )}
                        </DialogDescription>
                    </DialogHeader>
                    <VideoInput
                        url={replaceUrlInput}
                        setUrl={setReplaceUrlInput}
                        setVideoInformation={(videoInfo) => {
                            onReplaceMediaSelected?.(videoInfo);
                            setReplaceUrlInput("");
                            onClose?.();
                        }}
                        onUploadStart={() => setReplaceUploading(true)}
                        onUploadComplete={() => setReplaceUploading(false)}
                    />
                </DialogContent>
            </Dialog>
        </>
    );
}
