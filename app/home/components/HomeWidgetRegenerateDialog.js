"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import HomeFullscreenDialog from "./HomeFullscreenDialog";
import OutputSandbox from "@/src/components/sandbox/OutputSandbox";
import { ThemeContext } from "@/src/contexts/ThemeProvider";
import { HeaderAction } from "@/src/layout/HeaderControls";
import {
    regenerateWidgetHtml,
    saveAppletWidgetHtml,
} from "@/src/utils/appletWidgetHtml";

export default function HomeWidgetRegenerateDialog({
    applet,
    onSaved,
    onClose,
}) {
    const { t } = useTranslation();
    const { theme } = useContext(ThemeContext) || {};
    const appletId = String(applet.appletId);
    const [attempt, setAttempt] = useState(0);
    const [html, setHtml] = useState(null);
    const [error, setError] = useState(null);
    const [generating, setGenerating] = useState(true);
    const [saving, setSaving] = useState(false);
    const requestRef = useRef(null);
    const saveLock = useRef(false);
    const mounted = useRef(false);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        setGenerating(true);
        setError(null);
        // One request per explicit attempt, including Strict Mode effect replay.
        if (
            requestRef.current?.attempt !== attempt ||
            requestRef.current?.appletId !== appletId
        ) {
            requestRef.current = {
                attempt,
                appletId,
                promise: regenerateWidgetHtml(appletId, t),
            };
        }
        requestRef.current.promise
            .then((candidate) => {
                if (!cancelled) setHtml(candidate);
            })
            .catch((err) => {
                if (!cancelled)
                    setError(err?.message || t("Generation failed"));
            })
            .finally(() => {
                if (!cancelled) setGenerating(false);
            });
        return () => {
            cancelled = true;
        };
        // Translation updates must not start another generation.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appletId, attempt]);

    const save = async () => {
        if (!html || generating || saveLock.current) return;
        saveLock.current = true;
        setSaving(true);
        setError(null);
        try {
            await saveAppletWidgetHtml(appletId, html, t);
            if (mounted.current) onSaved(html);
        } catch (err) {
            if (mounted.current)
                setError(err?.message || t("Failed to save applet"));
        } finally {
            saveLock.current = false;
            if (mounted.current) setSaving(false);
        }
    };

    return (
        <HomeFullscreenDialog
            compact
            title={t("Regenerate widget")}
            onClose={() => {
                if (!saveLock.current) onClose();
            }}
            testId="home-widget-regenerate-dialog"
        >
            <div className="overflow-y-auto p-2 sm:p-6">
                <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                    {t(
                        "Preview a new design for {{name}}. Your current widget stays until you save. Saving updates the widget for everyone using this app.",
                        { name: applet.name || t("Untitled app") },
                    )}
                </p>
                <div
                    className="relative mx-auto h-[322px] w-full max-w-[562px] overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
                    aria-busy={generating}
                >
                    {html && (
                        <OutputSandbox
                            content={html}
                            height="320px"
                            autoResize={false}
                            theme={theme || "light"}
                        />
                    )}
                    {generating && (
                        <div
                            role="status"
                            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/95 p-6 text-center text-sm text-gray-600 dark:bg-gray-800/95 dark:text-gray-300"
                        >
                            <Loader2
                                className="h-5 w-5 animate-spin"
                                aria-hidden="true"
                            />
                            <p>{t("Designing and checking your widget…")}</p>
                            <p>
                                {t(
                                    "This may take a few minutes. You can close this preview to keep your current widget.",
                                )}
                            </p>
                        </div>
                    )}
                </div>
                {error && (
                    <p
                        role="alert"
                        className="mt-4 text-sm text-red-700 dark:text-red-300"
                    >
                        {error}
                    </p>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                    <HeaderAction
                        label={t("Keep current widget")}
                        onClick={onClose}
                        disabled={saving}
                    />
                    <HeaderAction
                        icon={RefreshCw}
                        label={t("Try another design")}
                        disabled={generating || saving}
                        onClick={() => setAttempt((value) => value + 1)}
                    />
                    <HeaderAction
                        variant="default"
                        label={saving ? t("Saving...") : t("Save widget")}
                        disabled={!html || generating || saving}
                        onClick={save}
                    />
                </div>
            </div>
        </HomeFullscreenDialog>
    );
}
