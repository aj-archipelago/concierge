"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { openAppletDiscussionInChat } from "../utils/openCanvasApplet";

export default function useOpenAppletDiscussion() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const { t } = useTranslation();
    const pending = useRef(null);
    const [isOpening, setIsOpening] = useState(false);
    const openDiscussion = useCallback(
        (applet, viewMode = "draft") => {
            if (pending.current) return pending.current;
            setIsOpening(true);
            pending.current = openAppletDiscussionInChat({
                appletId: applet.appletId || applet._id,
                viewMode,
                router,
                queryClient,
                t,
            })
                .then(() => true)
                .catch((error) => {
                    toast.error(error.message);
                    return false;
                })
                .finally(() => {
                    pending.current = null;
                    setIsOpening(false);
                });
            return pending.current;
        },
        [queryClient, router, t],
    );
    return { openDiscussion, isOpening };
}
