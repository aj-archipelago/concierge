"use client";

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import useOpenAppletDiscussion from "../../hooks/useOpenAppletDiscussion";

// Preserve existing Home edit links while routing app editing into saved chat.
export default function AppletDiscussionRedirect({
    applet,
    viewMode,
    onClose,
}) {
    const { openDiscussion } = useOpenAppletDiscussion();
    const { t } = useTranslation();
    const opening = useRef(null);
    useEffect(() => {
        let cancelled = false;
        if (!opening.current)
            opening.current = openDiscussion(applet, viewMode);
        opening.current.then((opened) => {
            if (!opened && !cancelled) onClose?.();
        });
        return () => {
            cancelled = true;
        };
    }, [applet, viewMode, openDiscussion, onClose]);
    return (
        <p
            role="status"
            className="p-4 text-sm text-gray-600 dark:text-gray-300"
        >
            {t("Opening applet...")}
        </p>
    );
}
