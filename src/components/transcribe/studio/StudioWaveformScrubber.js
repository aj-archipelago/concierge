"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { generateWaveformPeaks } from "./studioUtils";

export default function StudioWaveformScrubber({
    seed = "",
    currentTime = 0,
    duration = 0,
    isPlaying = false,
    onSeek,
    className,
}) {
    const { t } = useTranslation();
    const containerRef = useRef(null);
    const [hoverRatio, setHoverRatio] = useState(null);
    const [isDragging, setIsDragging] = useState(false);

    const peaks = useMemo(() => generateWaveformPeaks(seed, 64), [seed]);
    const progressRatio =
        duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

    const ratioFromClientX = (clientX) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return 0;
        return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    const seekToClientX = (clientX) => {
        if (!duration || duration <= 0) return;
        const ratio = ratioFromClientX(clientX);
        onSeek?.(ratio * duration);
    };

    return (
        <div
            ref={containerRef}
            role="slider"
            tabIndex={0}
            dir="ltr"
            aria-label={t("Seek audio")}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, Math.round(duration || 0))}
            aria-valuenow={Math.round(currentTime || 0)}
            onPointerDown={(e) => {
                setIsDragging(true);
                e.currentTarget.setPointerCapture?.(e.pointerId);
                seekToClientX(e.clientX);
            }}
            onPointerMove={(e) => {
                setHoverRatio(ratioFromClientX(e.clientX));
                if (isDragging) {
                    seekToClientX(e.clientX);
                }
            }}
            onPointerUp={(e) => {
                if (isDragging) {
                    setIsDragging(false);
                    e.currentTarget.releasePointerCapture?.(e.pointerId);
                }
            }}
            onPointerLeave={() => {
                setHoverRatio(null);
                setIsDragging(false);
            }}
            onKeyDown={(e) => {
                if (!duration) return;
                if (e.key === "ArrowRight") {
                    e.preventDefault();
                    onSeek?.(Math.min(duration, currentTime + 5));
                } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    onSeek?.(Math.max(0, currentTime - 5));
                }
            }}
            className={cn(
                "group relative flex h-12 w-full cursor-pointer select-none items-center gap-[3px] rounded-xl px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50",
                className,
            )}
        >
            {peaks.map((peak, idx) => {
                const barRatio = (idx + 0.5) / peaks.length;
                const isPlayed = barRatio <= progressRatio;
                const isHovered =
                    hoverRatio !== null &&
                    ((barRatio <= hoverRatio && barRatio > progressRatio) ||
                        (barRatio >= hoverRatio && barRatio <= progressRatio));
                const isNearHead =
                    isPlaying && Math.abs(barRatio - progressRatio) < 0.045;
                const heightPct = Math.round(peak * 100);

                return (
                    <span
                        key={idx}
                        className={cn(
                            "flex-1 rounded-full transition-colors duration-150",
                            isPlayed
                                ? "bg-sky-500 dark:bg-sky-400"
                                : isHovered
                                  ? "bg-sky-300 dark:bg-sky-600"
                                  : "bg-gray-300/80 group-hover:bg-gray-300 dark:bg-gray-700 dark:group-hover:bg-gray-600",
                            isNearHead &&
                                "animate-pulse motion-reduce:animate-none",
                        )}
                        style={{
                            height: `${Math.max(18, heightPct)}%`,
                        }}
                    />
                );
            })}
        </div>
    );
}
