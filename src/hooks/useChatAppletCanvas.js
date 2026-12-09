"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { loadCanvasApplet } from "../utils/openCanvasApplet";
import { openCanvasForChat } from "../stores/chatSlice";

export default function useChatAppletCanvas({
    activeChatId,
    urlChatId,
    ready,
    readOnly,
    discussionAppletId,
}) {
    const dispatch = useDispatch();
    const store = useStore();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const { t } = useTranslation();
    const canvasByChatId = useSelector((state) => state.chat.canvasByChatId);
    // App entry points navigate here before loading Canvas. Target the explicit
    // chat bucket so a slow fetch can never attach an app to another conversation.
    const restoredDiscussionRef = useRef(null);
    const [result, setResult] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const explicit = searchParams.get("openCanvasApplet")?.trim();
    const target = explicit || discussionAppletId;
    const key = `${urlChatId || activeChatId}:${target}:${searchParams.get("appletView") || "full"}`;
    const hasExistingCanvas = Boolean(
        canvasByChatId?.[String(activeChatId)]?.canvasTabs?.length,
    );
    const needsOpen =
        !readOnly &&
        /^[a-f\d]{24}$/i.test(target || "") &&
        (Boolean(explicit) ||
            (restoredDiscussionRef.current !== String(activeChatId) &&
                !hasExistingCanvas));
    const retry = useCallback(() => {
        setResult(null);
        setAttempt((value) => value + 1);
    }, []);
    useEffect(() => {
        if (
            !activeChatId ||
            (urlChatId && String(activeChatId) !== String(urlChatId))
        )
            return;
        if (!ready) return;
        const explicitApplet = searchParams.get("openCanvasApplet")?.trim();
        const discussionApplet = discussionAppletId;
        const param = explicitApplet || discussionApplet;
        if (!param || !/^[a-f\d]{24}$/i.test(param)) return;
        const chatId = String(activeChatId);
        if (!explicitApplet && restoredDiscussionRef.current === chatId) return;
        const stripOpenAppletParam = () => {
            if (!explicitApplet) return;
            const next = new URLSearchParams(searchParams.toString());
            for (const key of [
                "openCanvasApplet",
                "appletView",
                "appletDiscussion",
            ])
                next.delete(key);
            const query = next.toString();
            router.replace(query ? `${pathname}?${query}` : pathname, {
                scroll: false,
            });
        };
        if (readOnly) {
            stripOpenAppletParam();
            return;
        }
        // Chat restores UserState earlier in this effect flush. Read the
        // current store rather than the render snapshot, which can still be
        // empty and would replace a restored widget view with the full page.
        const bucket = store.getState().chat.canvasByChatId?.[chatId];
        if (!explicitApplet && bucket?.canvasTabs?.length) {
            restoredDiscussionRef.current = chatId;
            return;
        }
        let cancelled = false;
        loadCanvasApplet(param, {
            viewMode: searchParams.get("appletView") || "full",
            requireEditor:
                Boolean(discussionApplet) ||
                searchParams.get("appletDiscussion") === "1",
            t,
        })
            .then((canvas) => {
                if (cancelled) return;
                restoredDiscussionRef.current = chatId;
                dispatch(openCanvasForChat({ chatId, canvas }));
                setResult({ key, error: null });
                stripOpenAppletParam();
            })
            .catch((error) => {
                if (cancelled) return;
                setResult({ key, error: error.message });
            });
        return () => {
            cancelled = true;
        };
    }, [
        activeChatId,
        urlChatId,
        ready,
        searchParams,
        pathname,
        router,
        dispatch,
        store,
        readOnly,
        discussionAppletId,
        t,
        key,
        attempt,
    ]);

    return {
        isOpening: needsOpen && result?.key !== key,
        error: result?.key === key ? result.error : null,
        retry,
    };
}
