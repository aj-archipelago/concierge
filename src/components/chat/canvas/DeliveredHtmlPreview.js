"use client";

import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import CanvasBrowserLink, {
    teamPreviewUrl,
    workspacePreviewUrl,
} from "./CanvasBrowserLink";
import { TabContentLoader } from "./TabContentLoader";
import { useContentLoader } from "./useContentLoader";

export default function DeliveredHtmlPreview({ file, isActive, onClose }) {
    const { t } = useTranslation();
    const href =
        teamPreviewUrl(file.url) || workspacePreviewUrl(file.workspacePath);
    const source = file.deliveredHtml ? href : file.url;
    const { loading, error, content, retry } = useContentLoader({
        url: `${(process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "")}${source}`,
        isActive,
        failureError: t("canvas.previewLoadFailed"),
    });
    let frameHtml = content;
    if (content && file.deliveredHtml && href) {
        const base = document.createElement("base");
        base.href =
            (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "") + href;
        frameHtml = content.replace(
            /^(\s*<!doctype[^>]*>)?/i,
            (match) => match + base.outerHTML,
        );
    }
    return (
        <div className="relative h-full w-full">
            <TabContentLoader
                loading={loading}
                error={error}
                onRetry={retry}
                retryLabel={t("Retry")}
                loadingLabel={t("Loading...")}
            >
                <iframe
                    title={file.title}
                    srcDoc={frameHtml}
                    sandbox="allow-scripts allow-forms allow-popups allow-downloads"
                    className="h-full w-full border-0"
                />
            </TabContentLoader>
            <div className="absolute end-3 top-3 flex items-center gap-2">
                <CanvasBrowserLink href={href} overlay />
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t("Close canvas")}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white"
                >
                    <X size={17} />
                </button>
            </div>
        </div>
    );
}
