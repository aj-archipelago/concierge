"use client";

import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ThemeContext } from "@/src/contexts/ThemeProvider";
import { LanguageContext } from "@/src/contexts/LanguageProvider";
import OutputSandbox from "@/src/components/sandbox/OutputSandbox";
import { isValidObjectId } from "@/src/utils/helper";
import { resolveAppletHtml } from "@/src/utils/openCanvasApplet";
import { injectAppletIdMeta } from "@/src/utils/appletHtmlUtils";

export default function CanvasAppletPreview({ id, view }) {
    const { t } = useTranslation();
    const { theme } = useContext(ThemeContext);
    const { direction } = useContext(LanguageContext);
    const [preview, setPreview] = useState(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        setPreview(null);
        setFailed(false);
        async function load() {
            if (!isValidObjectId(id)) throw new Error("Invalid applet ID");
            const response = await fetch(
                `/api/canvas-applets/${encodeURIComponent(id)}`,
                {
                    cache: "no-store",
                    signal: controller.signal,
                },
            );
            if (!response.ok) throw new Error("Applet unavailable");
            const applet = await response.json();
            const canViewDraft = applet.isOwner || applet.isShared;
            const publishedVersion = applet.publishedVersionIndex;
            if (
                !canViewDraft &&
                !(
                    Number.isInteger(publishedVersion) &&
                    view === String(publishedVersion + 1)
                )
            )
                throw new Error("Draft access required");
            let content;
            if (view === "local") {
                if (applet.isOwner || applet.shareRole === "editor")
                    content = sessionStorage.getItem(`applet-preview:${id}`);
            } else if (view === "widget") content = applet.widgetHtml;
            else if (view === "draft")
                content = await resolveAppletHtml(applet);
            else if (/^[1-9]\d*$/.test(view))
                content = applet.htmlVersions?.[Number(view) - 1]?.content;
            if (!content) throw new Error("Version unavailable");
            if (controller.signal.aborted) return;
            if (applet.name) document.title = applet.name;
            setPreview({
                content: injectAppletIdMeta(content, id),
                path: applet.workspacePath?.startsWith("/workspace/files/")
                    ? applet.workspacePath.split(/[?#]/)[0]
                    : null,
            });
        }
        load().catch(() => {
            if (!controller.signal.aborted) setFailed(true);
        });
        return () => controller.abort();
    }, [id, view]);
    return (
        <main
            dir={direction}
            className="h-dvh w-full overflow-auto bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100"
        >
            {preview ? (
                <OutputSandbox
                    content={preview.content}
                    theme={theme}
                    baseHref={preview.path}
                    documentUrl={preview.path}
                    height="100%"
                    autoResize={false}
                />
            ) : (
                <p className="p-4" role="status">
                    {t(failed ? "canvas.previewUnavailable" : "Loading...")}
                </p>
            )}
        </main>
    );
}
