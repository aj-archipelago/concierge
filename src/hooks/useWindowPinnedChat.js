"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetActiveChatId, useGetChatById } from "../../app/queries/chats";
import {
    WINDOW_PINNED_CHAT_EVENT,
    clearWindowPinnedChatId,
    normalizeWindowChatId,
    readWindowPinnedChatId,
    writeWindowPinnedChatId,
} from "../utils/windowChatBinding";

function isMissingChatResponse({ data, error, isFetched, isError }) {
    const status = error?.response?.status;
    if (status === 400 || status === 403 || status === 404) {
        return true;
    }
    if (/not found|unauthorized/i.test(error?.message || "")) {
        return true;
    }
    return Boolean(isFetched && !isError && data === null);
}

/**
 * Pins a non-URL chat surface (such as /write or the docked ChatBox) to this
 * browser tab/window's own chat ID via sessionStorage so opening or switching
 * chats in another browser window never hijacks this window's conversation.
 */
export function useWindowPinnedChat(options = {}) {
    const {
        enabled = true,
        pollOnLoading = true,
        notifyOnChangeProps,
    } = options;
    const queryClient = useQueryClient();
    const [pinHydrated, setPinHydrated] = useState(false);
    const [pinnedChatId, setPinnedChatId] = useState(null);
    const rejectedChatIdRef = useRef(null);

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }

        const syncFromSession = () => {
            const stored = readWindowPinnedChatId();
            if (stored && stored !== rejectedChatIdRef.current) {
                setPinnedChatId(stored);
            } else if (!stored) {
                setPinnedChatId(null);
            }
            setPinHydrated(true);
        };

        syncFromSession();

        if (typeof window === "undefined") {
            return undefined;
        }
        window.addEventListener(WINDOW_PINNED_CHAT_EVENT, syncFromSession);
        return () => {
            window.removeEventListener(
                WINDOW_PINNED_CHAT_EVENT,
                syncFromSession,
            );
        };
    }, [enabled]);

    // Only consult the server-wide activeChatId when this window has not yet
    // pinned its own chat ID.
    const shouldQueryServerActiveChat = enabled && pinHydrated && !pinnedChatId;
    const serverActiveChatId = normalizeWindowChatId(
        useGetActiveChatId({ enabled: shouldQueryServerActiveChat }),
    );
    const resolvedServerFallbackId =
        shouldQueryServerActiveChat &&
        serverActiveChatId &&
        serverActiveChatId !== rejectedChatIdRef.current
            ? serverActiveChatId
            : null;

    useEffect(() => {
        if (!shouldQueryServerActiveChat || !resolvedServerFallbackId) {
            return;
        }
        setPinnedChatId(resolvedServerFallbackId);
        writeWindowPinnedChatId(resolvedServerFallbackId);
    }, [shouldQueryServerActiveChat, resolvedServerFallbackId]);

    const targetChatId = enabled
        ? pinnedChatId || resolvedServerFallbackId
        : null;

    const queryNotifyProps = notifyOnChangeProps
        ? Array.from(
              new Set([
                  ...notifyOnChangeProps,
                  "error",
                  "isFetched",
                  "isError",
              ]),
          )
        : undefined;

    const chatQuery = useGetChatById(targetChatId, {
        pollOnLoading,
        notifyOnChangeProps: queryNotifyProps,
    });

    const {
        data: chatData,
        error: chatError,
        isFetched: chatIsFetched,
        isError: chatIsError,
    } = chatQuery;

    useEffect(() => {
        if (!enabled || !pinnedChatId) return;
        if (chatData?._id) {
            rejectedChatIdRef.current = null;
            return;
        }
        if (
            !isMissingChatResponse({
                data: chatData,
                error: chatError,
                isFetched: chatIsFetched,
                isError: chatIsError,
            })
        ) {
            return;
        }

        rejectedChatIdRef.current = pinnedChatId;
        clearWindowPinnedChatId(pinnedChatId);
        setPinnedChatId(null);
        queryClient.invalidateQueries({ queryKey: ["userChatInfo"] });
    }, [
        enabled,
        pinnedChatId,
        chatData,
        chatError,
        chatIsFetched,
        chatIsError,
        queryClient,
    ]);

    return {
        ...chatQuery,
        chatId: targetChatId,
        pinnedChatId,
    };
}
