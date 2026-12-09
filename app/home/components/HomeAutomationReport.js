"use client";

import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { LanguageContext } from "../../../src/contexts/LanguageProvider";
import { convertMessageToMarkdown } from "../../../src/components/chat/ChatMessage";
import AutomationHtmlFrame from "../../../src/components/automations/AutomationHtmlFrame";
import {
    getAutomationReport,
    getAutomationRefreshNotice,
} from "../../../src/utils/homeAutomationReport";
import Loader from "../../components/loader";

export default function HomeAutomationReport({ block, variant = "widget" }) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const report = getAutomationReport(block);
    const latest = block.automationRun;
    const notice = getAutomationRefreshNotice(block);

    if (block.automationMissing) {
        return (
            <p className="px-3 py-2 text-red-600 dark:text-red-400">
                {t("Linked automation no longer exists.")}
            </p>
        );
    }
    if (!report) {
        if (["pending", "in_progress"].includes(latest?.status)) {
            return (
                <div className="m-2 flex items-center gap-4 text-gray-500 dark:text-gray-400">
                    <Loader />
                    {t("Running...")}
                </div>
            );
        }
        if (["failed", "cancelled", "abandoned"].includes(latest?.status)) {
            return (
                <p className="px-3 py-2 text-red-600 dark:text-red-400">
                    {t(
                        latest.status === "failed"
                            ? "Last run failed."
                            : "Latest refresh did not finish.",
                    )}
                </p>
            );
        }
        return (
            <p className="px-3 py-2 text-gray-500 dark:text-gray-400">
                {t("No report yet.")}
            </p>
        );
    }

    return (
        <div dir={direction} className="flex h-full min-h-0 flex-1 flex-col">
            {notice && (
                <div
                    role="status"
                    className="flex shrink-0 items-start gap-1.5 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-start text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
                >
                    <AlertTriangle
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    />
                    <span>{t(notice)}</span>
                </div>
            )}
            {report.hasHtmlOutput ? (
                <AutomationHtmlFrame
                    automationId={block.automation?._id || block.automationId}
                    taskId={report.taskId}
                    variant={variant}
                    cacheVersion={
                        report.updatedAt ||
                        report.completedAt ||
                        report.createdAt
                    }
                    title={
                        block.title?.trim() ||
                        block.automation?.name ||
                        t("Report")
                    }
                    className="min-h-0 flex-1 rounded-none"
                />
            ) : (
                <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
                    {convertMessageToMarkdown({
                        payload: report.summary,
                        tool: report.tool,
                    })}
                </div>
            )}
        </div>
    );
}
