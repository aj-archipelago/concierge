"use client";

import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";

export function workspacePreviewUrl(path) {
    if (!path?.startsWith("/workspace/files/") || !/\.html?$/i.test(path))
        return null;
    const parts = path.slice("/workspace/files/".length).split("/");
    if (
        parts.some(
            (part) =>
                !part || part === "." || part === ".." || part.includes("\\"),
        )
    )
        return null;
    return (
        "/workspace/files/" +
        parts.map(encodeURIComponent).join("/") +
        "?preview=1"
    );
}

export function teamPreviewUrl(url) {
    return /^\/api\/assistant-teams\/[a-f0-9]{24}\/artifacts\/\d{1,2}$/i.test(
        url || "",
    )
        ? url + "?preview=1"
        : null;
}

export default function CanvasBrowserLink({
    href,
    html,
    title,
    baseHref,
    overlay = false,
    localAppletId = null,
}) {
    const { t } = useTranslation();
    const label = t("Open HTML in new tab");
    const props = {
        title: label,
        "aria-label": label,
        className:
            "pointer-events-auto inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 " +
            (overlay
                ? "bg-black/70 text-white hover:bg-black/85"
                : "text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"),
    };
    const targetUrl =
        href &&
        `${(process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "")}${href}`;
    if (localAppletId && targetUrl) {
        const openLocalDraft = () => {
            const tab = window.open("about:blank", "_blank");
            if (!tab) return;
            tab.opener = null;
            try {
                // Tab-local copy keeps unsaved edits out of links and shared storage.
                tab.sessionStorage.setItem(
                    `applet-preview:${localAppletId}`,
                    html,
                );
                tab.location.replace(
                    new URL(targetUrl, window.location.origin).href,
                );
            } catch {
                tab.document.body.textContent = t("canvas.previewUnavailable");
            }
        };
        return (
            <button type="button" {...props} onClick={openLocalDraft}>
                <ExternalLink size={17} />
            </button>
        );
    }
    if (href)
        return (
            <a
                {...props}
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
            >
                <ExternalLink size={17} />
            </a>
        );
    if (!html) return null;

    // Plain HTML without a saved URL opens as an isolated snapshot.
    // Keep its markup inside an opaque frame, never in the tab's document.
    const openSnapshot = () => {
        const tab = window.open("about:blank", "_blank");
        if (!tab) return;
        tab.opener = null;
        tab.document.title = title || label;
        const frame = tab.document.createElement("iframe");
        frame.title = title || label;
        frame.setAttribute(
            "sandbox",
            "allow-scripts allow-forms allow-popups allow-downloads",
        );
        frame.style.cssText =
            "position:fixed;inset:0;width:100%;height:100%;border:0";
        if (baseHref) {
            const base = document.createElement("base");
            base.href = new URL(baseHref, window.location.origin).href;
            frame.srcdoc = html.replace(
                /^(\s*<!doctype[^>]*>)?/i,
                (match) => match + base.outerHTML,
            );
        } else frame.srcdoc = html;
        tab.document.body.append(frame);
    };
    return (
        <button type="button" {...props} onClick={openSnapshot}>
            <ExternalLink size={17} />
        </button>
    );
}
