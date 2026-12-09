"use client";

import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import TextareaAutosize from "react-textarea-autosize";
import {
    ArrowLeftRight,
    BookOpen,
    Check,
    ChevronDown,
    Columns2,
    Copy,
    Download,
    Edit3,
    FileText,
    ListMusic,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    Trash2,
    X,
} from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import { isYoutubeUrl } from "../../../utils/urlUtils";
import {
    buildDownloadContent,
    countWords,
    extractPlainTextFromTrack,
    filterCuesByQuery,
    findActiveCueIndex,
    getTrackDisplayMeta,
    parseSubtitleCues,
    rebuildVttFromCues,
    triggerTextDownload,
} from "./studioUtils";

function HighlightMatch({ text, query }) {
    const trimmed = String(query || "").trim();
    if (!trimmed) return text;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = String(text || "").split(new RegExp(`(${escaped})`, "gi"));
    return parts.map((part, idx) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
            <mark
                key={idx}
                className="rounded bg-amber-200/90 px-0.5 text-gray-900 dark:bg-amber-500/40 dark:text-amber-100"
            >
                {part}
            </mark>
        ) : (
            part
        ),
    );
}

function CueRow({
    cue,
    isActive,
    searchQuery,
    onSeek,
    onSaveText,
    registerRowRef,
    t,
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(cue.text);
    const textareaRef = useRef(null);

    useEffect(() => {
        setDraft(cue.text);
    }, [cue.text]);

    useEffect(() => {
        if (editing && textareaRef.current) {
            textareaRef.current.focus();
            const len = textareaRef.current.value?.length || 0;
            textareaRef.current.setSelectionRange?.(len, len);
        }
    }, [editing]);

    const commit = () => {
        setEditing(false);
        const trimmed = draft.trim();
        if (trimmed !== cue.text) {
            onSaveText?.(cue.index, trimmed);
        }
    };

    return (
        <div
            ref={(node) => registerRowRef?.(cue.index, node)}
            data-testid={`studio-cue-row-${cue.index}`}
            data-active={isActive ? "true" : "false"}
            data-editing={editing ? "true" : "false"}
            className={cn(
                "group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors",
                editing
                    ? "bg-white ring-1 ring-sky-400/80 dark:bg-gray-900 dark:ring-sky-500/80"
                    : isActive
                      ? "bg-sky-50/90 ring-1 ring-sky-200/80 dark:bg-sky-950/45 dark:ring-sky-800/70"
                      : "hover:bg-gray-50/90 dark:hover:bg-gray-800/50",
            )}
        >
            <button
                type="button"
                dir="ltr"
                onClick={() => onSeek?.(cue.startSeconds)}
                title={t("Jump to {{time}}", { time: cue.startLabel })}
                className={cn(
                    "mt-0.5 inline-flex min-h-7 shrink-0 items-center rounded-full px-2.5 font-mono text-xs font-medium tabular-nums transition-colors",
                    isActive
                        ? "bg-sky-600 text-white shadow-xs"
                        : "bg-gray-100 text-gray-600 hover:bg-sky-100 hover:text-sky-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-sky-900/50 dark:hover:text-sky-300",
                )}
            >
                {cue.startLabel}
            </button>

            <div className="min-w-0 flex-1 text-start">
                <div className="flex items-start justify-between gap-2">
                    {editing ? (
                        <TextareaAutosize
                            ref={textareaRef}
                            rows={1}
                            minRows={1}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    commit();
                                } else if (e.key === "Escape") {
                                    setDraft(cue.text);
                                    setEditing(false);
                                }
                            }}
                            onBlur={commit}
                            dir="auto"
                            title={t("Press Enter to save · Esc to cancel")}
                            aria-label={t("Edit cue")}
                            style={{ fontFamily: "inherit" }}
                            className="m-0 block w-full flex-1 resize-none overflow-hidden border-0 bg-transparent p-0 text-[15px] leading-6 text-gray-900 focus:outline-none focus:ring-0 dark:text-gray-100"
                        />
                    ) : (
                        <p
                            dir="auto"
                            onClick={() => setEditing(true)}
                            className="m-0 block flex-1 cursor-text whitespace-pre-wrap break-words p-0 text-[15px] leading-6 text-gray-800 dark:text-gray-100"
                        >
                            <HighlightMatch
                                text={cue.text}
                                query={searchQuery}
                            />
                        </p>
                    )}

                    {editing ? (
                        <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={commit}
                            aria-label={t("Save")}
                            title={t("Press Enter to save · Esc to cancel")}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white transition-colors hover:bg-sky-700"
                        >
                            <Check className="h-3.5 w-3.5" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setEditing(true)}
                            aria-label={t("Edit cue")}
                            title={t("Edit cue")}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-gray-400 opacity-70 transition-opacity hover:bg-gray-200/70 hover:text-sky-600 group-hover:opacity-100 dark:hover:bg-gray-700 dark:hover:text-sky-400 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                        >
                            <Pencil className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function StudioTranscriptCanvas({
    transcripts = [],
    activeIndex = 0,
    onSelectTrack,
    onRenameTrack,
    onDeleteTrack,
    onUpdateTrackText,
    onSeek,
    currentTime = 0,
    onOpenAddTrack,
    onRetranscribeAlternate,
    alternateModelLabel,
    isRetranscribing = false,
    isAutoTranscribing = false,
    mediaUrl = "",
    expandedHeight = false,
    compactHeight = false,
}) {
    const { t } = useTranslation();
    const { direction = "ltr" } = useContext(LanguageContext) || {};

    const [viewMode, setViewMode] = useState("cues"); // "cues" | "reading" | "compare"
    const [compareIndex, setCompareIndex] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [autoFollow, setAutoFollow] = useState(true);
    const [copied, setCopied] = useState(false);

    const [renamingIndex, setRenamingIndex] = useState(null);
    const [renameDraft, setRenameDraft] = useState("");
    const [confirmDeleteIndex, setConfirmDeleteIndex] = useState(null);

    const [isEditingText, setIsEditingText] = useState(false);
    const [plainDraft, setPlainDraft] = useState("");

    const scrollBoxRef = useRef(null);
    const rowRefsMap = useRef(new Map());

    const activeTrack = transcripts[activeIndex] || null;
    const isSubtitleTrack =
        activeTrack?.format === "vtt" || activeTrack?.format === "srt";

    useEffect(() => {
        if (transcripts.length < 2) {
            if (viewMode === "compare") setViewMode("cues");
            setCompareIndex(null);
            return;
        }
        if (
            compareIndex === null ||
            compareIndex === activeIndex ||
            !transcripts[compareIndex]
        ) {
            setCompareIndex(activeIndex === 0 ? 1 : 0);
        }
    }, [transcripts, activeIndex, compareIndex, viewMode]);

    useEffect(() => {
        setPlainDraft(activeTrack?.text || "");
        setIsEditingText(false);
        setConfirmDeleteIndex(null);
    }, [activeIndex, activeTrack?.text]);

    const cues = useMemo(
        () => (isSubtitleTrack ? parseSubtitleCues(activeTrack?.text) : []),
        [isSubtitleTrack, activeTrack?.text],
    );
    const filteredCues = useMemo(
        () => filterCuesByQuery(cues, searchQuery),
        [cues, searchQuery],
    );
    const activeCueIndex = useMemo(
        () => findActiveCueIndex(cues, currentTime),
        [cues, currentTime],
    );

    const compareTrack =
        compareIndex !== null ? transcripts[compareIndex] || null : null;
    const compareCues = useMemo(
        () =>
            compareTrack &&
            (compareTrack.format === "vtt" || compareTrack.format === "srt")
                ? parseSubtitleCues(compareTrack.text)
                : [],
        [compareTrack],
    );

    const readingText = useMemo(
        () => extractPlainTextFromTrack(activeTrack),
        [activeTrack],
    );
    const wordCount = useMemo(() => countWords(readingText), [readingText]);

    // Strictly inner-container auto-scroll — never uses scrollIntoView
    useEffect(() => {
        if (
            !autoFollow ||
            searchQuery.trim() ||
            viewMode !== "cues" ||
            activeCueIndex < 0
        ) {
            return;
        }
        const container = scrollBoxRef.current;
        const row = rowRefsMap.current.get(activeCueIndex);
        if (!container || !row) return;
        const rowTop = row.offsetTop;
        const rowBottom = rowTop + row.offsetHeight;
        const viewTop = container.scrollTop;
        const viewBottom = viewTop + container.clientHeight;
        if (rowTop < viewTop + 24 || rowBottom > viewBottom - 24) {
            container.scrollTop = Math.max(
                0,
                rowTop - Math.round(container.clientHeight * 0.3),
            );
        }
    }, [activeCueIndex, autoFollow, searchQuery, viewMode]);

    const handleCopyActive = async () => {
        const textToCopy =
            viewMode === "reading" || !isSubtitleTrack
                ? readingText
                : activeTrack?.text || "";
        if (!textToCopy) return;
        try {
            await navigator.clipboard.writeText(textToCopy);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // Clipboard unavailable
        }
    };

    const handleExport = (targetFormat) => {
        if (!activeTrack) return;
        const content = buildDownloadContent(activeTrack, targetFormat);
        const safeBase =
            String(activeTrack.name || "transcript")
                .trim()
                .replace(/[^\p{L}\p{N}_-]+/gu, "_") || "transcript";
        const ext = targetFormat === "timestamped" ? "txt" : targetFormat;
        triggerTextDownload(`${safeBase}.${ext}`, content);
    };

    const handleCueTextSave = (cueIdx, newCueText) => {
        const updated = cues.map((c) =>
            c.index === cueIdx ? { ...c, text: newCueText } : c,
        );
        onUpdateTrackText?.(rebuildVttFromCues(updated));
    };

    const commitRename = () => {
        if (renamingIndex === null) return;
        const nextName = renameDraft.trim();
        if (nextName) {
            onRenameTrack?.(renamingIndex, nextName);
        }
        setRenamingIndex(null);
    };

    if (transcripts.length === 0) {
        return (
            <div
                dir={direction}
                data-testid="studio-transcript-empty"
                className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-gray-200/80 bg-white/90 p-8 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900/90"
            >
                {isAutoTranscribing ? (
                    <div className="flex max-w-sm flex-col items-center space-y-3">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800">
                            <Loader2 className="h-6 w-6 animate-spin" />
                        </div>
                        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                            {t("Listening & crafting your transcript...")}
                        </h3>
                        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                            {t(
                                "Your synchronized cues and clean reading view will appear here automatically as soon as processing completes.",
                            )}
                        </p>
                    </div>
                ) : (
                    <div className="flex max-w-sm flex-col items-center space-y-3">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            <FileText className="h-6 w-6" />
                        </div>
                        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                            {t("No transcripts yet")}
                        </h3>
                        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                            {t(
                                "Generate subtitles or a formatted transcript, or upload an existing SRT/VTT file.",
                            )}
                        </p>
                        <button
                            type="button"
                            onClick={onOpenAddTrack}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-sky-600 px-5 text-xs font-medium text-white hover:bg-sky-700"
                        >
                            <Plus className="h-4 w-4" />
                            {t("Add subtitles or transcript")}
                        </button>
                    </div>
                )}
            </div>
        );
    }

    const canOfferAlternateRetry =
        Boolean(mediaUrl) &&
        !isYoutubeUrl(mediaUrl) &&
        !activeTrack?.isAlternative &&
        !activeTrack?.isLive &&
        !isRetranscribing;

    return (
        <div
            dir={direction}
            data-testid="studio-transcript-canvas"
            className="flex flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900"
        >
            {/* Consolidated Clean Editorial Header */}
            <div className="space-y-2.5 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
                {/* Row 1: Track Switcher (clean pills up to 3, crisp dropdown when 4+) + View Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                        {transcripts.length > 3 && renamingIndex === null
                            ? (() => {
                                  const activeMeta = getTrackDisplayMeta(
                                      activeTrack,
                                      activeIndex,
                                  );
                                  return (
                                      <div className="flex items-center gap-1">
                                          <DropdownMenu>
                                              <DropdownMenuTrigger asChild>
                                                  <button
                                                      type="button"
                                                      data-testid="studio-track-dropdown"
                                                      className="inline-flex min-h-8 items-center gap-2 rounded-full bg-sky-50 px-3 text-xs font-medium text-sky-950 ring-1 ring-sky-200 transition-colors hover:bg-sky-100/80 dark:bg-sky-950/60 dark:text-sky-100 dark:ring-sky-800"
                                                  >
                                                      <span className="max-w-[180px] truncate">
                                                          {activeMeta.title}
                                                      </span>
                                                      <span className="rounded-full bg-white/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-sky-700 dark:bg-sky-900/70 dark:text-sky-200">
                                                          {activeIndex + 1}/
                                                          {transcripts.length}
                                                      </span>
                                                      <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                                                  </button>
                                              </DropdownMenuTrigger>
                                              <DropdownMenuContent
                                                  align="start"
                                                  className="min-w-[220px]"
                                              >
                                                  {transcripts.map(
                                                      (tr, idx) => {
                                                          const meta =
                                                              getTrackDisplayMeta(
                                                                  tr,
                                                                  idx,
                                                              );
                                                          const selected =
                                                              idx ===
                                                              activeIndex;
                                                          return (
                                                              <DropdownMenuItem
                                                                  key={`${tr?.name || "track"}-${idx}`}
                                                                  onClick={() =>
                                                                      onSelectTrack?.(
                                                                          idx,
                                                                      )
                                                                  }
                                                                  className="flex items-center justify-between gap-3 text-xs"
                                                              >
                                                                  <span
                                                                      className={cn(
                                                                          "truncate",
                                                                          selected &&
                                                                              "font-semibold text-sky-700 dark:text-sky-300",
                                                                      )}
                                                                  >
                                                                      {
                                                                          meta.title
                                                                      }
                                                                  </span>
                                                                  <span className="shrink-0 font-mono text-[10px] uppercase text-gray-400">
                                                                      {
                                                                          meta.badge
                                                                      }
                                                                  </span>
                                                              </DropdownMenuItem>
                                                          );
                                                      },
                                                  )}
                                              </DropdownMenuContent>
                                          </DropdownMenu>
                                          {!activeTrack?.isLive ? (
                                              <button
                                                  type="button"
                                                  aria-label={t("Rename track")}
                                                  title={t("Rename track")}
                                                  onClick={() => {
                                                      setRenamingIndex(
                                                          activeIndex,
                                                      );
                                                      setRenameDraft(
                                                          activeTrack?.name ||
                                                              activeMeta.title,
                                                      );
                                                  }}
                                                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-sky-600 dark:hover:bg-gray-800 dark:hover:text-sky-300"
                                              >
                                                  <Pencil className="h-3.5 w-3.5" />
                                              </button>
                                          ) : null}
                                      </div>
                                  );
                              })()
                            : transcripts.map((track, idx) => {
                                  const isSelected = idx === activeIndex;
                                  const isRenamingThis = renamingIndex === idx;
                                  const meta = getTrackDisplayMeta(track, idx);

                                  if (isRenamingThis) {
                                      return (
                                          <div
                                              key={idx}
                                              className="flex shrink-0 items-center rounded-full border border-sky-400 bg-white px-3 py-1 dark:bg-gray-800"
                                          >
                                              <input
                                                  autoFocus
                                                  type="text"
                                                  value={renameDraft}
                                                  onChange={(e) =>
                                                      setRenameDraft(
                                                          e.target.value,
                                                      )
                                                  }
                                                  onKeyDown={(e) => {
                                                      if (e.key === "Enter")
                                                          commitRename();
                                                      if (e.key === "Escape")
                                                          setRenamingIndex(
                                                              null,
                                                          );
                                                  }}
                                                  onBlur={commitRename}
                                                  className="w-36 bg-transparent text-xs font-medium text-gray-900 focus:outline-none dark:text-gray-100"
                                              />
                                          </div>
                                      );
                                  }

                                  return (
                                      <div
                                          key={`${track?.name || "track"}-${idx}`}
                                          className={cn(
                                              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors",
                                              isSelected
                                                  ? "bg-sky-50 font-medium text-sky-950 ring-1 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-100 dark:ring-sky-800"
                                                  : "bg-gray-100/80 text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:bg-gray-800/70 dark:text-gray-300 dark:hover:bg-gray-800",
                                          )}
                                      >
                                          <button
                                              type="button"
                                              onClick={() =>
                                                  onSelectTrack?.(idx)
                                              }
                                              className="max-w-[165px] truncate"
                                          >
                                              {meta.title}
                                          </button>
                                          {meta.badge ? (
                                              <span className="font-mono text-[10px] uppercase opacity-55">
                                                  {meta.badge}
                                              </span>
                                          ) : null}
                                          {isSelected && !track?.isLive ? (
                                              <button
                                                  type="button"
                                                  aria-label={t("Rename track")}
                                                  title={t("Rename track")}
                                                  onClick={() => {
                                                      setRenamingIndex(idx);
                                                      setRenameDraft(
                                                          track?.name ||
                                                              meta.title,
                                                      );
                                                  }}
                                                  className="rounded-full p-0.5 text-gray-400 hover:text-sky-600 dark:hover:text-sky-300"
                                              >
                                                  <Pencil className="h-3 w-3" />
                                              </button>
                                          ) : null}
                                      </div>
                                  );
                              })}

                        <button
                            type="button"
                            onClick={onOpenAddTrack}
                            aria-label={t("Add track")}
                            title={t("Add subtitles or transcript")}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-sky-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-sky-400"
                        >
                            <Plus className="h-4 w-4" />
                        </button>
                    </div>

                    {isSubtitleTrack ? (
                        <div
                            role="group"
                            aria-label={t("Transcript view mode")}
                            className="inline-flex shrink-0 rounded-full bg-gray-100 p-0.5 dark:bg-gray-800"
                        >
                            <button
                                type="button"
                                onClick={() => setViewMode("cues")}
                                className={cn(
                                    "inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-all",
                                    viewMode === "cues"
                                        ? "bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white"
                                        : "text-gray-600 hover:text-gray-900 dark:text-gray-400",
                                )}
                            >
                                <ListMusic className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">
                                    {t("Timed")}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("reading")}
                                className={cn(
                                    "inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-all",
                                    viewMode === "reading"
                                        ? "bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white"
                                        : "text-gray-600 hover:text-gray-900 dark:text-gray-400",
                                )}
                            >
                                <BookOpen className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">
                                    {t("Reading")}
                                </span>
                            </button>
                            {transcripts.length >= 2 ? (
                                <button
                                    type="button"
                                    onClick={() => setViewMode("compare")}
                                    className={cn(
                                        "inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-all",
                                        viewMode === "compare"
                                            ? "bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white"
                                            : "text-gray-600 hover:text-gray-900 dark:text-gray-400",
                                    )}
                                >
                                    <Columns2 className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">
                                        {t("Compare")}
                                    </span>
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {/* Row 2: Slim Search + Quick Copy / Export / Edit / Delete */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative min-w-[160px] flex-1 sm:max-w-xs">
                        <Search
                            className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={t("Search transcript...")}
                            aria-label={t("Search transcript")}
                            className="min-h-9 w-full rounded-full bg-gray-100/80 pe-14 ps-8 text-xs text-gray-800 placeholder-gray-400 transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/25 dark:bg-gray-800/80 dark:text-gray-100 dark:focus:bg-gray-800"
                        />
                        {searchQuery ? (
                            <div className="absolute end-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
                                {isSubtitleTrack ? (
                                    <span className="font-mono text-[10px] tabular-nums text-gray-400">
                                        {filteredCues.length}/{cues.length}
                                    </span>
                                ) : null}
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    aria-label={t("Clear search")}
                                    className="rounded-full p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ) : null}
                    </div>

                    <div className="flex items-center gap-1.5">
                        {!isSubtitleTrack ? (
                            <button
                                type="button"
                                onClick={() => setIsEditingText((v) => !v)}
                                className={cn(
                                    "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                                    isEditingText
                                        ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300"
                                        : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800",
                                )}
                            >
                                <Edit3 className="h-3.5 w-3.5" />
                                {isEditingText ? t("Done") : t("Edit")}
                            </button>
                        ) : null}

                        <button
                            type="button"
                            onClick={handleCopyActive}
                            aria-label={t("Copy")}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                        >
                            {copied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                                <Copy className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden sm:inline">
                                {copied ? t("Copied") : t("Copy")}
                            </span>
                        </button>

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    type="button"
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">
                                        {t("Export")}
                                    </span>
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {isSubtitleTrack ? (
                                    <>
                                        <DropdownMenuItem
                                            className="text-xs"
                                            onClick={() => handleExport("srt")}
                                        >
                                            {t("Download SRT")}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            className="text-xs"
                                            onClick={() => handleExport("vtt")}
                                        >
                                            {t("Download VTT")}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            className="text-xs"
                                            onClick={() =>
                                                handleExport("timestamped")
                                            }
                                        >
                                            {t("Download timestamped .txt")}
                                        </DropdownMenuItem>
                                    </>
                                ) : null}
                                <DropdownMenuItem
                                    className="text-xs"
                                    onClick={() => handleExport("txt")}
                                >
                                    {t("Download .txt")}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        {!activeTrack?.isLive ? (
                            confirmDeleteIndex === activeIndex ? (
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onDeleteTrack?.(activeIndex);
                                            setConfirmDeleteIndex(null);
                                        }}
                                        className="min-h-8 rounded-full bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700"
                                    >
                                        {t("Delete")}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setConfirmDeleteIndex(null)
                                        }
                                        className="min-h-8 rounded-full px-2.5 text-xs text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                                    >
                                        {t("Cancel")}
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setConfirmDeleteIndex(activeIndex)
                                    }
                                    aria-label={t("Delete track")}
                                    title={t("Delete track")}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>
                            )
                        ) : null}
                    </div>
                </div>
            </div>

            {/* Spacious Reading / Cue Body */}
            <div
                ref={scrollBoxRef}
                className={cn(
                    "overflow-y-auto p-3 sm:p-5",
                    compactHeight
                        ? "min-h-[180px] max-h-[34vh]"
                        : expandedHeight
                          ? "min-h-[320px] max-h-[65vh]"
                          : "min-h-[320px] max-h-[58vh]",
                )}
            >
                {viewMode === "compare" && compareTrack ? (
                    (() => {
                        const leftMeta = getTrackDisplayMeta(
                            activeTrack,
                            activeIndex,
                        );
                        const rightMeta = getTrackDisplayMeta(
                            compareTrack,
                            compareIndex,
                        );
                        const handleSwapCompare = () => {
                            if (compareIndex === null) return;
                            const prevActive = activeIndex;
                            const prevCompare = compareIndex;
                            onSelectTrack?.(prevCompare);
                            setCompareIndex(prevActive);
                        };

                        return (
                            <div
                                data-testid="studio-compare-view"
                                className="space-y-3"
                            >
                                {/* Clear 2-Column Compare Header */}
                                <div className="grid grid-cols-1 items-center gap-2 rounded-xl border border-gray-200/80 bg-gray-50/90 p-2.5 text-xs dark:border-gray-800 dark:bg-gray-800/60 sm:grid-cols-[1fr_auto_1fr]">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500" />
                                        <span className="shrink-0 text-[11px] font-medium text-gray-400">
                                            {t("Left")}
                                        </span>
                                        <select
                                            aria-label={t("Primary track")}
                                            value={activeIndex}
                                            onChange={(e) => {
                                                const next = parseInt(
                                                    e.target.value,
                                                    10,
                                                );
                                                if (next === compareIndex) {
                                                    setCompareIndex(
                                                        activeIndex,
                                                    );
                                                }
                                                onSelectTrack?.(next);
                                            }}
                                            className="min-h-8 min-w-0 flex-1 truncate rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                                        >
                                            {transcripts.map((tr, idx) => (
                                                <option key={idx} value={idx}>
                                                    {
                                                        getTrackDisplayMeta(
                                                            tr,
                                                            idx,
                                                        ).title
                                                    }
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleSwapCompare}
                                        aria-label={t("Swap compared tracks")}
                                        title={t("Swap compared tracks")}
                                        className="mx-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 transition-colors hover:border-sky-300 hover:text-sky-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                                    >
                                        <ArrowLeftRight className="h-3.5 w-3.5" />
                                    </button>

                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                                        <span className="shrink-0 text-[11px] font-medium text-gray-400">
                                            {t("Right")}
                                        </span>
                                        <select
                                            aria-label={t("Compare with track")}
                                            value={compareIndex ?? ""}
                                            onChange={(e) =>
                                                setCompareIndex(
                                                    parseInt(
                                                        e.target.value,
                                                        10,
                                                    ),
                                                )
                                            }
                                            className="min-h-8 min-w-0 flex-1 truncate rounded-full border border-gray-200 bg-white px-3 text-xs font-medium text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                                        >
                                            {transcripts.map((tr, idx) =>
                                                idx === activeIndex ? null : (
                                                    <option
                                                        key={idx}
                                                        value={idx}
                                                    >
                                                        {
                                                            getTrackDisplayMeta(
                                                                tr,
                                                                idx,
                                                            ).title
                                                        }
                                                    </option>
                                                ),
                                            )}
                                        </select>
                                    </div>
                                </div>

                                {cues.length > 0 && compareCues.length > 0 ? (
                                    <div className="space-y-2">
                                        <div className="hidden grid-cols-[64px_1fr_1fr] gap-2.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400 sm:grid">
                                            <span>{t("Time")}</span>
                                            <span className="truncate text-sky-700 dark:text-sky-300">
                                                {leftMeta.title} ({cues.length})
                                            </span>
                                            <span className="truncate ps-3 text-indigo-700 dark:text-indigo-300">
                                                {rightMeta.title} (
                                                {compareCues.length})
                                            </span>
                                        </div>

                                        {filteredCues.map((cue) => {
                                            const paired =
                                                compareCues[cue.index] ||
                                                compareCues.find(
                                                    (c) =>
                                                        Math.abs(
                                                            c.startSeconds -
                                                                cue.startSeconds,
                                                        ) <= 1.5,
                                                );
                                            const isActive =
                                                cue.index === activeCueIndex;
                                            return (
                                                <div
                                                    key={cue.index}
                                                    className={cn(
                                                        "grid grid-cols-1 gap-2.5 rounded-xl p-3 sm:grid-cols-[64px_1fr_1fr]",
                                                        isActive
                                                            ? "bg-sky-50/80 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:ring-sky-800"
                                                            : "bg-gray-50/50 dark:bg-gray-800/30",
                                                    )}
                                                >
                                                    <button
                                                        type="button"
                                                        dir="ltr"
                                                        onClick={() =>
                                                            onSeek?.(
                                                                cue.startSeconds,
                                                            )
                                                        }
                                                        className="h-7 self-start justify-self-start rounded-full bg-white px-2.5 font-mono text-xs font-medium tabular-nums text-sky-700 ring-1 ring-gray-200 hover:bg-sky-50 dark:bg-gray-800 dark:text-sky-300 dark:ring-gray-700"
                                                    >
                                                        {cue.startLabel}
                                                    </button>
                                                    <div className="text-start">
                                                        <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400 sm:hidden">
                                                            {leftMeta.title}
                                                        </span>
                                                        <p
                                                            dir="auto"
                                                            className="text-[15px] leading-relaxed text-gray-800 dark:text-gray-100"
                                                        >
                                                            <HighlightMatch
                                                                text={cue.text}
                                                                query={
                                                                    searchQuery
                                                                }
                                                            />
                                                        </p>
                                                    </div>
                                                    <div className="border-t border-gray-200/70 pt-2 text-start dark:border-gray-700/70 sm:border-s sm:border-t-0 sm:ps-3 sm:pt-0">
                                                        <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 sm:hidden">
                                                            {rightMeta.title}
                                                        </span>
                                                        <p
                                                            dir="auto"
                                                            className="text-[15px] leading-relaxed text-gray-700 dark:text-gray-200"
                                                        >
                                                            {paired?.text ||
                                                                "—"}
                                                        </p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-start dark:bg-gray-800/50">
                                            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                                                {leftMeta.title}
                                            </p>
                                            <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-gray-800 dark:text-gray-100">
                                                {readingText}
                                            </div>
                                        </div>
                                        <div className="space-y-1.5 rounded-xl bg-gray-50 p-4 text-start dark:bg-gray-800/50">
                                            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                                                {rightMeta.title}
                                            </p>
                                            <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-gray-800 dark:text-gray-100">
                                                {extractPlainTextFromTrack(
                                                    compareTrack,
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })()
                ) : isSubtitleTrack &&
                  viewMode === "cues" &&
                  cues.length > 0 ? (
                    <div className="space-y-1">
                        {filteredCues.length > 0 ? (
                            filteredCues.map((cue) => (
                                <CueRow
                                    key={`${activeIndex}-${cue.index}`}
                                    cue={cue}
                                    isActive={cue.index === activeCueIndex}
                                    searchQuery={searchQuery}
                                    onSeek={onSeek}
                                    onSaveText={handleCueTextSave}
                                    registerRowRef={(idx, node) => {
                                        if (node) {
                                            rowRefsMap.current.set(idx, node);
                                        } else {
                                            rowRefsMap.current.delete(idx);
                                        }
                                    }}
                                    t={t}
                                />
                            ))
                        ) : (
                            <p className="py-12 text-center text-sm text-gray-400">
                                {t("No matching lines found.")}
                            </p>
                        )}
                    </div>
                ) : isEditingText ? (
                    <div className="space-y-3">
                        <textarea
                            value={plainDraft}
                            onChange={(e) => setPlainDraft(e.target.value)}
                            dir="auto"
                            rows={14}
                            className="w-full rounded-xl border border-sky-400 bg-white p-4 text-[15px] leading-relaxed text-gray-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-sky-500 dark:bg-gray-800 dark:text-gray-100"
                        />
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setPlainDraft(activeTrack?.text || "");
                                    setIsEditingText(false);
                                }}
                                className="min-h-10 rounded-full border border-gray-300 px-4 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                                {t("Cancel")}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    onUpdateTrackText?.(plainDraft);
                                    setIsEditingText(false);
                                }}
                                className="min-h-10 rounded-full bg-sky-600 px-5 text-xs font-medium text-white hover:bg-sky-700"
                            >
                                {t("Save")}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div
                        data-testid="studio-reading-view"
                        dir="auto"
                        className="mx-auto max-w-3xl whitespace-pre-wrap text-start text-[15px] leading-8 text-gray-800 dark:text-gray-100"
                    >
                        <HighlightMatch
                            text={readingText || activeTrack?.text || ""}
                            query={searchQuery}
                        />
                    </div>
                )}
            </div>

            {/* Subtle Footer Meta Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/50 px-4 py-2.5 text-xs text-gray-400 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-500">
                <div className="flex flex-wrap items-center gap-3">
                    {isSubtitleTrack && cues.length > 0 ? (
                        <span>
                            {t("{{count}} cues", { count: cues.length })}
                        </span>
                    ) : null}
                    <span>{t("{{count}} words", { count: wordCount })}</span>
                    {isSubtitleTrack && viewMode === "cues" ? (
                        <button
                            type="button"
                            onClick={() => setAutoFollow((v) => !v)}
                            className={cn(
                                "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                                autoFollow
                                    ? "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                                    : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
                            )}
                        >
                            {autoFollow
                                ? t("Auto-follow on")
                                : t("Auto-follow off")}
                        </button>
                    ) : null}
                </div>

                {canOfferAlternateRetry ? (
                    <button
                        type="button"
                        onClick={onRetranscribeAlternate}
                        className="inline-flex items-center gap-1.5 font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {alternateModelLabel
                            ? t("Try again with {{model}}", {
                                  model: alternateModelLabel,
                              })
                            : t("Transcribe again using an alternate model")}
                    </button>
                ) : null}
            </div>
        </div>
    );
}
