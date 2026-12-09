"use client";

import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { XCircle } from "lucide-react";
import { useCancelTask, useInbox } from "../../../app/queries/notifications";

const ACTIVE_REVIEW_STATUSES = new Set(["pending", "in_progress"]);

export function selectActiveChatFileReviews(requests, chatId) {
    if (!chatId || !Array.isArray(requests)) return [];
    const targetChatId = String(chatId);
    return requests.filter(
        (item) =>
            item?.inboxKind === "task" &&
            item.type === "file-review" &&
            ACTIVE_REVIEW_STATUSES.has(item.status) &&
            String(item.invokedFrom?.chatId || "") === targetChatId,
    );
}

export default function ChatFileReviewBanner({ chatId }) {
    const { t } = useTranslation();
    const { data: inboxData } = useInbox();
    const cancelTask = useCancelTask();

    const activeReviews = useMemo(
        () => selectActiveChatFileReviews(inboxData?.requests, chatId),
        [inboxData?.requests, chatId],
    );

    if (activeReviews.length === 0) {
        return null;
    }

    const handleCancel = (taskId) => {
        if (
            typeof window !== "undefined" &&
            !window.confirm(t("Are you sure you want to cancel this task?"))
        ) {
            return;
        }
        cancelTask.mutate(taskId);
    };

    return (
        <div
            data-testid="chat-file-review-banner"
            className="mx-auto w-full max-w-4xl px-2 sm:px-4 pb-2 space-y-2"
            role="status"
            aria-live="polite"
        >
            {activeReviews.map((task) => {
                const taskId = String(task._id);
                const progressValue =
                    typeof task.progress === "number" &&
                    Number.isFinite(task.progress)
                        ? Math.max(0, Math.min(1, task.progress))
                        : 0;
                const percent = Math.round(progressValue * 100);
                const completedSections =
                    task.fileReviewProgress?.completedSections;
                const totalSections = task.fileReviewProgress?.totalSections;
                const stageText =
                    (typeof task.statusText === "string" &&
                        task.statusText.trim()) ||
                    t("Queued for file review");

                return (
                    <div
                        key={taskId}
                        className="rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/80 dark:bg-sky-950/40 px-3 py-2 text-xs text-gray-800 dark:text-gray-100 shadow-xs"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <span
                                    className="inline-block h-2 w-2 shrink-0 rounded-full bg-sky-500 animate-pulse"
                                    aria-hidden="true"
                                />
                                <span className="font-semibold text-sky-900 dark:text-sky-200 shrink-0">
                                    {t("task_type_file_review", "File review")}
                                </span>
                                <span className="text-gray-600 dark:text-gray-300 truncate">
                                    {stageText}
                                </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {typeof totalSections === "number" &&
                                    totalSections > 0 && (
                                        <span className="rounded bg-white/80 dark:bg-gray-800 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800">
                                            {completedSections ?? 0}/
                                            {totalSections}
                                        </span>
                                    )}
                                {percent > 0 && percent < 100 && (
                                    <span className="text-[11px] font-medium text-gray-600 dark:text-gray-300 tabular-nums">
                                        {percent}%
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => handleCancel(taskId)}
                                    disabled={cancelTask.isPending}
                                    className="p-0.5 text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 rounded-full transition-colors disabled:opacity-50"
                                    title={t("Cancel task")}
                                    aria-label={t("Cancel task")}
                                >
                                    <XCircle className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-sky-900/60">
                            <div
                                className={`h-full rounded-full bg-sky-600 dark:bg-sky-400 transition-all duration-300 ${
                                    progressValue === 0 ? "animate-pulse" : ""
                                }`}
                                style={{
                                    width: `${progressValue > 0 ? Math.max(4, percent) : 15}%`,
                                }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
