"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Code2, Loader2, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export function formatBuildElapsed(seconds) {
    const safe = Math.max(0, Math.floor(seconds || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function getBuildMilestones({
    stage,
    streamedCode,
    t,
    variant = "applet",
}) {
    const code = streamedCode || "";
    const hasChunks = code.length > 0;
    const hasStyles = /<style|tailwind|gradient|@keyframes/i.test(code);
    const hasStructure = /<body|<canvas|<svg|<main|<section/i.test(code);
    const hasLogic = /<script|ConciergeSDK|addEventListener/i.test(code);
    const isPolishing = stage === "reviewing" || stage === "saving";
    const isHome = variant === "home";

    return [
        {
            id: "plan",
            label: isHome
                ? t("Planning your home page")
                : t("Planning your app"),
            done: stage !== "planning",
            active: stage === "planning",
        },
        {
            id: "design",
            label: t("Designing layout & visual system"),
            done: hasChunks || isPolishing,
            active: stage === "generating" && !hasChunks,
        },
        {
            id: "style",
            label: t("Composing colors, light & typography"),
            done: (hasStyles && hasStructure) || isPolishing,
            active: hasChunks && !hasStructure && !isPolishing,
        },
        {
            id: "scene",
            label: t("Building interactive scene & controls"),
            done: (hasStructure && hasLogic) || isPolishing,
            active: hasStructure && !hasLogic && !isPolishing,
        },
        {
            id: "wire",
            label: isHome
                ? t("Wiring Concierge portals & interactions")
                : t("Wiring interactions & live logic"),
            done: isPolishing,
            active: hasLogic && !isPolishing,
        },
        {
            id: "polish",
            label:
                stage === "saving"
                    ? isHome
                        ? t("Setting your new Home...")
                        : t("Saving & opening your app...")
                    : isHome
                      ? t("Final polish & verification")
                      : t("Saving & launching your app"),
            done: false,
            active: isPolishing,
        },
    ];
}

export default function AppletCreationStudio({
    variant = "applet",
    prompt = "",
    stage = "generating",
    plan = "",
    streamedCode = "",
    elapsedSeconds,
    startedAt,
    onCancel,
    testId,
    t: tProp,
    className,
}) {
    const { t: hookT } = useTranslation();
    const t = tProp || hookT;
    const rawGradientId = useId();
    const gradientId = `studioGlow-${rawGradientId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

    const [showStream, setShowStream] = useState(true);
    const [expandPlan, setExpandPlan] = useState(false);
    const [confirmingCancel, setConfirmingCancel] = useState(false);
    const [internalElapsed, setInternalElapsed] = useState(() =>
        startedAt
            ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
            : 0,
    );
    const codeScrollRef = useRef(null);

    const usesControlledElapsed = typeof elapsedSeconds === "number";
    useEffect(() => {
        if (usesControlledElapsed) return undefined;
        const origin = startedAt || Date.now();
        setInternalElapsed(
            Math.max(0, Math.floor((Date.now() - origin) / 1000)),
        );
        const id = setInterval(() => {
            setInternalElapsed(
                Math.max(0, Math.floor((Date.now() - origin) / 1000)),
            );
        }, 1000);
        return () => clearInterval(id);
    }, [startedAt, usesControlledElapsed]);

    const resolvedElapsed = usesControlledElapsed
        ? elapsedSeconds
        : internalElapsed;

    const code = streamedCode || "";
    const hasChunks = code.length > 0;
    const lineCount = hasChunks ? code.split("\n").length : 0;
    const byteSize = hasChunks
        ? typeof Blob !== "undefined"
            ? new Blob([code]).size
            : code.length
        : 0;
    const kbWritten = hasChunks ? (byteSize / 1024).toFixed(1) : "0.0";

    const milestones = useMemo(
        () => getBuildMilestones({ stage, streamedCode: code, t, variant }),
        [stage, code, t, variant],
    );

    const completedCount = milestones.filter((m) => m.done).length;
    const progressPercent =
        stage === "saving"
            ? 96
            : stage === "reviewing"
              ? 88
              : Math.min(
                    84,
                    Math.max(
                        10,
                        Math.round((completedCount / milestones.length) * 84) +
                            (hasChunks ? 8 : 0),
                    ),
                );

    const codeTail = useMemo(() => {
        if (!hasChunks) return "";
        const lines = code.split("\n");
        return lines.slice(-20).join("\n");
    }, [hasChunks, code]);

    useEffect(() => {
        if (showStream && codeScrollRef.current) {
            codeScrollRef.current.scrollTop =
                codeScrollRef.current.scrollHeight;
        }
    }, [codeTail, showStream]);

    const isHome = variant === "home";
    const headline =
        stage === "planning"
            ? isHome
                ? t("Imagining your home page...")
                : t("Imagining your app...")
            : stage === "generating" && !hasChunks
              ? isHome
                  ? t("Designing your dreamscape...")
                  : t("Designing your app...")
              : stage === "generating"
                ? t("Crafting live in real time...")
                : stage === "reviewing"
                  ? t("Adding the finishing touches...")
                  : isHome
                    ? t("Setting your new Home...")
                    : t("Saving & opening your app...");

    const isLongPlan = Boolean(plan && plan.length > 160);
    const resolvedTestId =
        testId || (isHome ? "home-creation-studio" : "applet-creation-studio");

    return (
        <div
            data-testid={resolvedTestId}
            className={cn("space-y-3 text-start", className)}
            role="status"
            aria-live="polite"
        >
            {/* Luminous animated atelier header */}
            <div className="relative overflow-hidden rounded-xl border border-sky-200/80 bg-gradient-to-br from-slate-950 via-sky-950 to-indigo-950 px-4 py-3 text-white shadow-inner dark:border-sky-800/70">
                <svg
                    aria-hidden="true"
                    viewBox="0 0 320 120"
                    className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
                    preserveAspectRatio="xMidYMid slice"
                >
                    <defs>
                        <radialGradient
                            id={gradientId}
                            cx="75%"
                            cy="35%"
                            r="60%"
                        >
                            <stop
                                offset="0%"
                                stopColor="#38bdf8"
                                stopOpacity="0.55"
                            />
                            <stop
                                offset="55%"
                                stopColor="#818cf8"
                                stopOpacity="0.18"
                            />
                            <stop
                                offset="100%"
                                stopColor="#0f172a"
                                stopOpacity="0"
                            />
                        </radialGradient>
                    </defs>
                    <rect
                        width="320"
                        height="120"
                        fill={`url(#${gradientId})`}
                    />
                    <circle
                        cx="245"
                        cy="56"
                        r="38"
                        fill="none"
                        stroke="#38bdf8"
                        strokeOpacity="0.35"
                        strokeDasharray="4 6"
                        className="origin-[245px_56px] animate-[spin_24s_linear_infinite] motion-reduce:animate-none"
                    />
                    <circle
                        cx="245"
                        cy="56"
                        r="22"
                        fill="none"
                        stroke="#a5b4fc"
                        strokeOpacity="0.45"
                        strokeDasharray="3 5"
                        className="origin-[245px_56px] animate-[spin_14s_linear_infinite_reverse] motion-reduce:animate-none"
                    />
                    <circle cx="52" cy="24" r="1.5" fill="#e0f2fe" />
                    <circle cx="118" cy="18" r="1.2" fill="#bae6fd" />
                    <circle cx="184" cy="92" r="1.6" fill="#c7d2fe" />
                    <circle cx="288" cy="26" r="1.8" fill="#7dd3fc" />
                    <circle cx="245" cy="56" r="4" fill="#38bdf8" />
                </svg>

                <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/20 ring-1 ring-sky-400/40">
                                <Sparkles className="h-3.5 w-3.5 animate-pulse text-sky-300 motion-reduce:animate-none" />
                            </span>
                            <h3 className="truncate text-sm font-semibold tracking-tight text-white sm:text-base">
                                {headline}
                            </h3>
                        </div>
                        {prompt ? (
                            <p className="truncate text-xs text-sky-100/80">
                                {prompt}
                            </p>
                        ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-xs text-sky-100 ring-1 ring-white/15">
                            {formatBuildElapsed(resolvedElapsed)}
                        </span>
                        {hasChunks && (
                            <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 font-mono text-xs text-emerald-200 ring-1 ring-emerald-400/30">
                                {lineCount} {t("lines")} · {kbWritten} KB
                            </span>
                        )}
                    </div>
                </div>

                {/* Progress bar */}
                <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400 transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>
            </div>

            {/* Compact collapsible blueprint */}
            {plan ? (
                <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-xs text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/35 dark:text-sky-100">
                    <div className="flex items-start justify-between gap-2">
                        <p
                            className={cn(
                                "min-w-0 leading-relaxed",
                                !expandPlan && "line-clamp-2",
                            )}
                        >
                            <span className="font-semibold text-sky-700 dark:text-sky-300">
                                {t("Blueprint")}:{" "}
                            </span>
                            <span>{plan}</span>
                        </p>
                        {isLongPlan ? (
                            <button
                                type="button"
                                onClick={() => setExpandPlan((v) => !v)}
                                className="min-h-10 shrink-0 rounded-md px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:text-sky-300 dark:hover:bg-sky-900/50 sm:min-h-8"
                            >
                                {expandPlan
                                    ? t("Show less")
                                    : t("Show full blueprint")}
                            </button>
                        ) : null}
                    </div>
                </div>
            ) : null}

            {/* Compact stream-driven milestones */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {milestones.map((item) => (
                    <div
                        key={item.id}
                        className={cn(
                            "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors",
                            item.done
                                ? "border-emerald-200/80 bg-emerald-50/60 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                                : item.active
                                  ? "border-sky-300 bg-sky-50/90 text-sky-950 shadow-sm dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100"
                                  : "border-gray-200/80 bg-gray-50/50 text-gray-500 dark:border-gray-700/70 dark:bg-gray-800/40 dark:text-gray-400",
                        )}
                    >
                        {item.done ? (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                <Check className="h-3 w-3" />
                            </span>
                        ) : item.active ? (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600 dark:text-sky-400 motion-reduce:animate-none" />
                        ) : (
                            <span className="ms-1 me-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-300 dark:bg-gray-600" />
                        )}
                        <span className="truncate font-medium">
                            {item.label}
                        </span>
                    </div>
                ))}
            </div>

            {/* Interactive live code stream (scrolls strictly inside its own box) */}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-slate-950 dark:border-gray-700">
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-200">
                        <span
                            className={cn(
                                "h-2 w-2 rounded-full",
                                hasChunks
                                    ? "animate-pulse bg-emerald-400 motion-reduce:animate-none"
                                    : "animate-pulse bg-sky-400 motion-reduce:animate-none",
                            )}
                        />
                        <Code2 className="h-3.5 w-3.5 text-sky-400" />
                        <span className="font-medium">
                            {hasChunks
                                ? t("Live build stream")
                                : isHome
                                  ? t("Architecting your page")
                                  : t("Architecting your app")}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowStream((v) => !v)}
                        className="min-h-10 rounded-md px-2 text-xs font-medium text-sky-300 transition-colors hover:bg-white/10 sm:min-h-8"
                    >
                        {showStream ? t("Hide stream") : t("Show stream")}
                    </button>
                </div>
                {showStream ? (
                    hasChunks ? (
                        <div
                            ref={codeScrollRef}
                            className="max-h-36 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-relaxed text-sky-100/90 sm:max-h-44"
                        >
                            <pre
                                className="whitespace-pre-wrap break-words"
                                dir="ltr"
                            >
                                {codeTail}
                                <span className="ms-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-sky-400 align-middle motion-reduce:animate-none" />
                            </pre>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 px-3.5 py-4 text-xs text-slate-300">
                            <Sparkles className="h-4 w-4 shrink-0 animate-pulse text-sky-400 motion-reduce:animate-none" />
                            <span>
                                {stage === "planning"
                                    ? isHome
                                        ? t(
                                              "Mapping your idea to interactive visuals and Concierge portals...",
                                          )
                                        : t(
                                              "Mapping your idea to an interactive interface and live capabilities...",
                                          )
                                    : t(
                                          "Thinking through layout, animations, and interactions — live code will stream here as drafting begins.",
                                      )}
                            </span>
                        </div>
                    )
                ) : null}
            </div>

            {onCancel ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {confirmingCancel ? (
                        <>
                            <span className="text-xs text-gray-600 dark:text-gray-300">
                                {t("Stop this build?")}
                            </span>
                            <button
                                type="button"
                                onClick={() => setConfirmingCancel(false)}
                                className="min-h-10 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                            >
                                {t("Keep building")}
                            </button>
                            <button
                                type="button"
                                onClick={onCancel}
                                className="min-h-10 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700"
                            >
                                {t("Stop build")}
                            </button>
                        </>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setConfirmingCancel(true)}
                            className="min-h-10 rounded-lg border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                        >
                            {t("Cancel")}
                        </button>
                    )}
                </div>
            ) : null}
        </div>
    );
}
