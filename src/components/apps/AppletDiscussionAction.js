"use client";

import { Loader2, MessageSquare } from "lucide-react";
import { useTranslation } from "react-i18next";
import { HeaderAction } from "../../layout/HeaderControls";
import useOpenAppletDiscussion from "../../hooks/useOpenAppletDiscussion";

export function canDiscussApplet(applet) {
    return (
        applet?.canEdit === true ||
        applet?.isOwner === true ||
        applet?.shareRole === "editor"
    );
}

// Keep the agent and the app together, regardless of where the user opened it.
export default function AppletDiscussionAction({
    applet,
    viewMode = "draft",
    iconOnly = false,
    disabled = false,
}) {
    const { t } = useTranslation();
    const { openDiscussion, isOpening } = useOpenAppletDiscussion();
    if (!canDiscussApplet(applet)) return null;
    return (
        <>
            <HeaderAction
                icon={isOpening ? Loader2 : MessageSquare}
                label={t("Discuss with agent")}
                variant={iconOnly ? "ghost" : "outline"}
                className={
                    iconOnly
                        ? "w-10 px-0 text-gray-600 dark:text-gray-300 dark:hover:bg-gray-700 sm:w-10 sm:px-0 [&>span]:hidden"
                        : "text-gray-700 dark:text-gray-200"
                }
                disabled={disabled || isOpening}
                aria-busy={isOpening}
                onClick={(event) => {
                    event.stopPropagation();
                    void openDiscussion(applet, viewMode);
                }}
            />
        </>
    );
}
