"use client";
import AssistantPicker from "../colleagues/AssistantPicker";
import { useCurrentEntityTarget } from "../../contexts/CurrentEntityContext";
import { LanguageContext } from "../../contexts/LanguageProvider";
import { AppHeaderPortal, useAppHeader } from "../../contexts/AppHeaderContext";

import { useTranslation } from "react-i18next";
import ChatContent from "./ChatContent";
import ChatTeamActivity from "../teams/ChatTeamActivity";
import Canvas from "./Canvas";
import MobileTabBar from "./MobileTabBar";
import {
    useGetChatById,
    useSetActiveChatId,
    useAddChat,
    useUpdateChat,
} from "../../../app/queries/chats";
import { useWindowPinnedChat } from "../../hooks/useWindowPinnedChat";
import { writeWindowPinnedChatId } from "../../utils/windowChatBinding";
import {
    useContext,
    useState,
    useEffect,
    useRef,
    useMemo,
    useId,
    useCallback,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSelector, useDispatch } from "react-redux";
import { CurrentUserContext, AuthContext } from "../../App";
import { useParams, useRouter } from "next/navigation";
import { usePageContext } from "../../contexts/PageContextProvider";
import {
    CHAT_CONTEXTUAL_TOOLS,
    CHAT_TOOL_HANDLERS,
} from "../../../app/chat/chatTools";
import {
    SLACK_CONTEXTUAL_TOOLS,
    SLACK_TOOL_HANDLERS,
} from "../../../app/chat/slackTools";
import { useMcpServers } from "../../hooks/useMcpServers";
import axios from "../../../app/utils/axios-client";
import {
    setCanvasVisibility,
    openCanvas,
    openCanvasForChat,
    closeCanvas,
    restoreCanvasState,
    setActiveCanvasChat,
    stripCanvasPersistContent,
} from "../../stores/chatSlice";
import { ChatActivityProvider, ChatEntityIcon } from "./ChatActivity";
import { Users, Copy, Info, ChevronDown, MoreHorizontal } from "lucide-react";
import { useEntities } from "../../hooks/useEntities";
import { useChatEntitySelection } from "../../hooks/useChatEntitySelection";
import ActiveToolsList from "./ActiveToolsList";
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogAction,
    AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import ChatTopMenu from "./ChatTopMenu";
import useChatAppletCanvas from "../../hooks/useChatAppletCanvas";
import { TabContentLoader } from "./canvas/TabContentLoader";
import ShareButton from "@/components/share/ShareButton";
import { resolveStableChatOwnerState } from "./chatShareVisibility";

/**
 * Determines which chat to use based on URL and viewing state.
 * Matches the logic in ChatContent.js for consistency:
 * 1. If viewing a read-only chat, use viewingChat
 * 2. Otherwise, if URL chat is available, use urlChat
 * 3. Otherwise, fall back to active chat
 */
function getChatToUse(urlChatId, urlChat, viewingChat, activeChat) {
    // If viewing a read-only chat, use it directly
    if (viewingChat && viewingChat.readOnly) {
        return viewingChat;
    }

    if (urlChatId) {
        if (urlChat) {
            return urlChat;
        }
        if (activeChat?._id && String(activeChat._id) === String(urlChatId)) {
            return activeChat;
        }
        return null;
    }

    // Fall back to active chat when no URL chat is specified
    return activeChat;
}

function Chat({ viewingChat = null, chatIdOverride = null, instantOnly }) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const params = useParams();
    const router = useRouter();
    const routeChatId = chatIdOverride || params?.id;
    const urlChatId = routeChatId;
    const updateChatHook = useUpdateChat();
    const setActiveChatId = useSetActiveChatId();
    const addChat = useAddChat();
    const { data: activeChat, chatId: pinnedActiveChatId } =
        useWindowPinnedChat({
            enabled: !urlChatId,
            pollOnLoading: !urlChatId,
            notifyOnChangeProps: ["data"],
        });
    const { data: urlChat, error: urlChatError } = useGetChatById(urlChatId, {
        notifyOnChangeProps: ["data", "error"],
    });
    const queryClient = useQueryClient();

    // Memoize chat determination to avoid recalculation on every render.
    // Keep a ref to the last non-null value for the *same* chat so transient
    // query gaps never pass null to ChatContent (unmounting the composer),
    // while never leaking a previous chat's messages into a different chat.
    const lastChatRef = useRef(null);
    const confirmedOwnerChatIdRef = useRef(null);
    const expectedChatId =
        viewingChat?.readOnly && viewingChat?._id
            ? String(viewingChat._id)
            : urlChatId
              ? String(urlChatId)
              : pinnedActiveChatId
                ? String(pinnedActiveChatId)
                : null;
    const rawChat = useMemo(
        () => getChatToUse(urlChatId, urlChat, viewingChat, activeChat),
        [urlChatId, urlChat, viewingChat, activeChat],
    );
    if (rawChat) {
        lastChatRef.current = rawChat;
    }
    const safeLastChat =
        lastChatRef.current &&
        (!expectedChatId ||
            String(lastChatRef.current?._id || "") === expectedChatId)
            ? lastChatRef.current
            : null;
    const chat = rawChat ?? safeLastChat;
    const activeChatId = useMemo(
        () =>
            viewingChat?.readOnly && viewingChat?._id
                ? String(viewingChat._id)
                : urlChatId
                  ? String(urlChatId)
                  : chat?._id
                    ? String(chat._id)
                    : pinnedActiveChatId || undefined,
        [
            viewingChat?.readOnly,
            viewingChat?._id,
            urlChatId,
            chat?._id,
            pinnedActiveChatId,
        ],
    );
    // Force a fresh ChatContent instance when the user truly switches chats.
    const chatContentInstanceKey = useMemo(() => {
        if (
            routeChatId &&
            routeChatId !== "undefined" &&
            routeChatId !== "null"
        ) {
            return `route:${String(routeChatId)}`;
        }

        if (viewingChat?._id) {
            return `view:${String(viewingChat._id)}`;
        }

        if (activeChatId) {
            return `active:${String(activeChatId)}`;
        }

        return "chat:default";
    }, [routeChatId, viewingChat?._id, activeChatId]);
    const user = useContext(CurrentUserContext);
    const readOnly = Boolean(viewingChat?.readOnly || chat?.readOnly);
    useEffect(() => {
        if (
            chat?.canonicalChatId &&
            String(chat.canonicalChatId) !== String(chat._id)
        )
            router.replace(`/chat/${encodeURIComponent(chat.canonicalChatId)}`);
    }, [chat?._id, chat?.canonicalChatId, router]);
    const publicChatOwner = viewingChat?.owner || chat?.owner;
    const { setPageContext, clearPageContext } = usePageContext();
    const { mcpServers: connectedMcpServers } = useMcpServers();
    const slackBotConnected = !!connectedMcpServers?.slack?.hasBotToken;
    const dispatch = useDispatch();
    const previewTeamFile = useCallback(
        (file, chatId) => {
            dispatch(
                openCanvasForChat({
                    chatId: String(chatId),
                    canvas: {
                        type: "html",
                        title: file.name,
                        filename: file.name,
                        url: file.url,
                        canvasChrome: "hidden",
                    },
                }),
            );
        },
        [dispatch],
    );

    useEffect(() => {
        if (!urlChatId || !urlChatError) return;
        const status = urlChatError?.response?.status;
        const isNotFound =
            status === 404 || /not found/i.test(urlChatError?.message || "");
        if (!isNotFound) return;

        const activeChats = queryClient.getQueryData(["activeChats"]) || [];
        const userChatInfo = queryClient.getQueryData(["userChatInfo"]) || {};
        const remainingActive = Array.isArray(activeChats)
            ? activeChats.filter(
                  (chat) => String(chat?._id) !== String(urlChatId),
              )
            : [];
        const fallbackRecent = Array.isArray(userChatInfo.recentChatIds)
            ? userChatInfo.recentChatIds.filter(
                  (id) => String(id) !== String(urlChatId),
              )
            : [];
        const nextActiveId =
            remainingActive[0]?._id || fallbackRecent[0] || null;

        if (nextActiveId) {
            router.replace(`/chat/${String(nextActiveId)}`);
        } else {
            router.replace("/chat");
        }
    }, [urlChatError, urlChatId, queryClient, router]);

    // Set up contextual tools for chat page
    useEffect(() => {
        const tools = slackBotConnected
            ? [...CHAT_CONTEXTUAL_TOOLS, ...SLACK_CONTEXTUAL_TOOLS]
            : CHAT_CONTEXTUAL_TOOLS;
        const handlers = slackBotConnected
            ? { ...CHAT_TOOL_HANDLERS, ...SLACK_TOOL_HANDLERS }
            : CHAT_TOOL_HANDLERS;

        setPageContext(
            tools,
            null, // No page context data needed for chat page
            handlers,
            null,
            "chat-page",
        );

        return () => {
            clearPageContext("chat-page");
        };
    }, [setPageContext, clearPageContext, slackBotConnected]);

    // Track the last URL chat ID we've updated to prevent duplicate calls
    const lastUpdatedUrlChatId = useRef(null);

    // Record this URL chat as the current browser tab's pinned chat and update
    // the server-side default once per navigation for brand-new tabs.
    useEffect(() => {
        if (!urlChatId) {
            return;
        }

        // Skip if viewing a read-only chat or chat doesn't exist
        if (viewingChat || !urlChat || urlChat.readOnly) {
            return;
        }

        const normalizedUrlChatId = String(urlChatId);
        if (String(urlChat._id || "") !== normalizedUrlChatId) {
            return;
        }
        writeWindowPinnedChatId(normalizedUrlChatId);

        if (normalizedUrlChatId === lastUpdatedUrlChatId.current) {
            return;
        }

        // Skip if our tab's cache already reflects this active chat
        const cachedActiveChatId = queryClient.getQueryData([
            "userChatInfo",
        ])?.activeChatId;
        if (String(cachedActiveChatId || "") === normalizedUrlChatId) {
            lastUpdatedUrlChatId.current = normalizedUrlChatId;
            return;
        }

        // Update active chat ID asynchronously in the background (non-blocking)
        // for fresh tabs without hijacking already-open windows.
        lastUpdatedUrlChatId.current = normalizedUrlChatId;
        setActiveChatId.mutate(normalizedUrlChatId, {
            onError: (error) => {
                console.error("Error updating active chat ID:", error);
                // Reset on error so we can retry
                lastUpdatedUrlChatId.current = null;
            },
        });
    }, [urlChatId, viewingChat, urlChat, setActiveChatId, queryClient]);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [showSharedByDialog, setShowSharedByDialog] = useState(false);
    const [entityMenuOpen, setEntityMenuOpen] = useState(false);
    const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
    const entityMenuId = useId();
    const overflowMenuId = useId();
    const entityMenuRef = useRef(null);
    const overflowMenuRef = useRef(null);

    const defaultAiName = user?.aiName || "Concierge";
    const { entities, defaultEntityId, entitiesLoaded } = useEntities(
        defaultAiName,
        {
            userId: user?.contextId,
            personalEntityId: user?.personalEntityId,
            selectedEntityId: chat?.selectedEntityId,
        },
    );
    const { selectedEntityId: effectiveSelectedEntityId, setSelectedEntityId } =
        useChatEntitySelection({
            chat,
            entities,
            defaultEntityId,
            entitiesLoaded,
            readOnly,
            updateChat: updateChatHook.mutate,
        });
    useCurrentEntityTarget(effectiveSelectedEntityId);
    const canvasContent = useSelector((state) => state.chat?.canvasContent);
    const canvasVisible = useSelector(
        (state) => state.chat?.canvasVisible ?? true,
    );
    const canvasWidth = useSelector((state) => state.chat?.canvasWidth);
    const canvasByChatId = useSelector(
        (state) => state.chat?.canvasByChatId || {},
    );

    useEffect(() => {
        if (!entityMenuOpen && !overflowMenuOpen) return;

        const handlePointerDown = (event) => {
            if (
                entityMenuOpen &&
                !entityMenuRef.current?.contains(event.target)
            ) {
                setEntityMenuOpen(false);
            }

            if (
                overflowMenuOpen &&
                !overflowMenuRef.current?.contains(event.target)
            ) {
                setOverflowMenuOpen(false);
            }
        };
        const handleKeyDown = (event) => {
            if (event.key === "Escape") {
                setEntityMenuOpen(false);
                setOverflowMenuOpen(false);
            }
        };

        document.addEventListener("pointerdown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [entityMenuOpen, overflowMenuOpen]);

    useEffect(() => {
        if (readOnly) {
            setEntityMenuOpen(false);
        }
    }, [readOnly]);

    // Switch the active canvas bucket whenever the chat changes so each chat
    // sees its own open tabs/applet. setActiveCanvasChat snapshots the prior
    // chat's bucket and loads the new one (or creates an empty one).
    useEffect(() => {
        dispatch(
            setActiveCanvasChat(activeChatId ? String(activeChatId) : null),
        );
    }, [activeChatId, dispatch]);

    // Restore + persist canvas across page reloads via UserState (Mongo).
    // Restore runs once after userState first loads; persist runs on any
    // canvas state change once we've restored. Persistence is per-chat
    // (canvasByChatId) so each chat keeps its own canvas across sessions.
    const { userState, debouncedUpdateUserState } = useContext(AuthContext);
    const canvasRestoredRef = useRef(false);
    useEffect(() => {
        if (canvasRestoredRef.current) return;
        if (!userState) return;
        canvasRestoredRef.current = true;
        if (userState.canvas) {
            dispatch(restoreCanvasState(userState.canvas));
        }
    }, [userState, dispatch]);
    useEffect(() => {
        if (!canvasRestoredRef.current) return;
        if (!debouncedUpdateUserState) return;
        const stripBucket = (bucket) => ({
            canvasContent: stripCanvasPersistContent(bucket?.canvasContent),
            canvasTabs: (bucket?.canvasTabs || []).map((tab) => ({
                ...tab,
                content: stripCanvasPersistContent(tab.content),
            })),
            activeTabId: bucket?.activeTabId ?? null,
            canvasVisible:
                typeof bucket?.canvasVisible === "boolean"
                    ? bucket.canvasVisible
                    : true,
        });
        const byChatId = {};
        for (const [chatId, bucket] of Object.entries(canvasByChatId)) {
            // Skip the throwaway pending bucket — it migrates into a real
            // chat on setActiveCanvasChat and isn't worth persisting.
            if (chatId === "__pending__") continue;
            byChatId[chatId] = stripBucket(bucket);
        }
        debouncedUpdateUserState({
            canvas: { byChatId },
        });
    }, [canvasByChatId, debouncedUpdateUserState]);

    const appletCanvas = useChatAppletCanvas({
        activeChatId,
        urlChatId,
        ready: Boolean(userState),
        readOnly,
        discussionAppletId: chat?.discussionAppletId,
    });

    // Mobile detection
    const [isMobile, setIsMobile] = useState(false);
    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth < 768);
        };
        checkMobile();
        window.addEventListener("resize", checkMobile);
        return () => window.removeEventListener("resize", checkMobile);
    }, []);

    // Swipe gesture support for mobile
    const [touchStart, setTouchStart] = useState(null);
    const [touchEnd, setTouchEnd] = useState(null);
    const minSwipeDistance = 50;

    const onTouchStart = (e) => {
        if (!isMobile) return;
        setTouchEnd(null);
        setTouchStart(e.targetTouches[0].clientX);
    };

    const onTouchMove = (e) => {
        if (!isMobile) return;
        setTouchEnd(e.targetTouches[0].clientX);
    };

    const onTouchEnd = () => {
        if (!isMobile || !touchStart || !touchEnd) return;
        const distance = touchStart - touchEnd;
        const isLeftSwipe = distance > minSwipeDistance;
        const isRightSwipe = distance < -minSwipeDistance;

        if (isLeftSwipe && canvasVisible && canvasContent) {
            // Swipe left to go to Chat
            dispatch(setCanvasVisibility(false));
        }
        if (isRightSwipe && !canvasVisible && canvasContent) {
            // Swipe right to go to Canvas
            dispatch(setCanvasVisibility(true));
        }
    };

    const handleEntityChange = (value) => {
        const newEntityId = value === defaultAiName ? "" : value;
        setSelectedEntityId(newEntityId);
        if (activeChatId) {
            updateChatHook.mutate({
                chatId: activeChatId,
                selectedEntityId: newEntityId,
            });
        }
    };

    const fetchFullChatIfNeeded = async (chatToFetch) => {
        if (!chatToFetch?._id) return chatToFetch;
        if (!chatToFetch?.messagesTruncated && !chatToFetch?.hasMoreMessages) {
            return chatToFetch;
        }
        const { data } = await axios.get(
            `/api/chats/${String(chatToFetch._id)}`,
        );
        return data || chatToFetch;
    };

    const handleExportActiveChat = async () => {
        try {
            const chatToExport = await fetchFullChatIfNeeded(
                viewingChat || chat,
            );
            if (!chatToExport?._id || !chatToExport?.messages?.length) return;

            const now = new Date();
            const stamp = now.toISOString().replace(/[:T]/g, "-").split(".")[0];
            const fileName = `chat-${String(chatToExport._id)}-${stamp}.json`;
            const blob = new Blob([JSON.stringify(chatToExport, null, 2)], {
                type: "application/json",
            });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(a.href);
        } catch (error) {
            console.error("Error exporting chat:", error);
        }
    };

    const handleDelete = async () => {
        try {
            if (activeChatId) {
                updateChatHook.mutate({
                    chatId: activeChatId,
                    messages: [],
                    title: "",
                });
            }
        } catch (error) {
            console.error("Error deleting chat:", error);
        }
    };

    // Only the chat owner can manage sharing settings. Keep confirmed
    // ownership stable while send/stream cache updates briefly omit isOwner.
    const ownerState = resolveStableChatOwnerState({
        chat,
        readOnly,
        publicChatOwner,
        confirmedOwnerChatId: confirmedOwnerChatIdRef.current,
    });
    confirmedOwnerChatIdRef.current = ownerState.confirmedOwnerChatId;
    const isChatOwner = ownerState.isChatOwner;
    const hasMessages =
        Array.isArray(chat?.messages) && chat.messages.length > 0;
    const selectedEntity = entities.find(
        (entity) => entity.id === effectiveSelectedEntityId,
    );
    const selectedEntityLabel = selectedEntity ? t(selectedEntity.name) : null;

    const handleCopyChat = async () => {
        try {
            const chatToCopy = await fetchFullChatIfNeeded(viewingChat || chat);
            if (!chatToCopy?._id || !chatToCopy?.messages?.length) return;

            const { _id } = await addChat.mutateAsync({
                messages: chatToCopy.messages,
                title: chatToCopy.title
                    ? `${t("Copy of")} ${chatToCopy.title}`
                    : t("Copy of chat"),
            });
            setShowSharedByDialog(false);
            router.push(`/chat/${_id}`);
        } catch (error) {
            console.error("Error copying chat:", error);
        }
    };

    const handleCanvasToggle = () => {
        if (canvasContent) {
            if (canvasVisible) {
                dispatch(closeCanvas());
                dispatch(setCanvasVisibility(false));
            } else {
                dispatch(setCanvasVisibility(true));
            }
            return;
        }

        dispatch(
            openCanvas({
                type: "empty",
                title: t("Canvas") || "Canvas",
            }),
        );
    };

    const headerActionClassName =
        "h-10 min-w-10 shrink-0 rounded-lg border-transparent bg-transparent px-2.5 text-gray-600 hover:bg-gray-100 dark:border-transparent dark:bg-transparent dark:text-gray-300 dark:hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500";

    const appHeader = useAppHeader();

    const renderEntityControl = () => {
        const buttonClassName =
            "flex h-10 min-w-0 max-w-full items-center gap-2 rounded-md px-1 text-gray-800 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 aria-expanded:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700 dark:aria-expanded:bg-gray-700";
        const label = selectedEntityLabel || t("Select entity");
        const isInteractive = !readOnly;

        const content = (
            <>
                <span className="min-w-0 text-start leading-tight">
                    {selectedEntityLabel ? (
                        <span className="block truncate text-sm font-medium sm:text-base">
                            {selectedEntityLabel}
                        </span>
                    ) : (
                        label
                    )}
                </span>
                {isInteractive ? (
                    <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-gray-400 dark:text-gray-400" />
                ) : null}
            </>
        );

        if (isInteractive) {
            return (
                <div
                    ref={entityMenuRef}
                    className="relative flex min-w-0 max-w-xs"
                >
                    <button
                        type="button"
                        className={buttonClassName}
                        aria-label={t("Select entity")}
                        title={label}
                        aria-haspopup="menu"
                        aria-expanded={entityMenuOpen}
                        aria-controls={
                            entityMenuOpen ? entityMenuId : undefined
                        }
                        onClick={() => setEntityMenuOpen((open) => !open)}
                    >
                        {content}
                    </button>
                    {entityMenuOpen ? (
                        <div
                            id={entityMenuId}
                            role="menu"
                            className="absolute start-0 top-full z-50 mt-2 max-h-72 w-56 sm:w-64 max-w-[calc(100vw-6rem)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 text-gray-950 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                        >
                            <AssistantPicker
                                accountId={user?._id || user?.contextId}
                                onSelect={(assistant) => {
                                    setEntityMenuOpen(false);
                                    handleEntityChange(assistant.id);
                                }}
                            />
                        </div>
                    ) : null}
                </div>
            );
        }

        return (
            <div
                className="flex h-10 min-w-0 items-center px-1 text-gray-800 dark:text-gray-100"
                title={label}
            >
                {content}
            </div>
        );
    };

    const renderSharedStatus = ({ mobile = false } = {}) => {
        if (publicChatOwner) {
            return (
                <button
                    type="button"
                    onClick={() => setShowSharedByDialog(true)}
                    className={`flex items-center gap-1.5 rounded-md border bg-sky-50 dark:bg-sky-900/20 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400 ${
                        mobile
                            ? "h-10 px-2.5 text-xs"
                            : "h-10 px-3 text-xs hover:bg-sky-100 dark:hover:bg-sky-900/30"
                    }`}
                    title={`${t("Shared by")} ${publicChatOwner?.name || publicChatOwner?.username || ""}`}
                >
                    <Users className="w-4 h-4" />
                    <span>{t("Shared")}</span>
                    {!mobile ? <Info className="w-3.5 h-3.5" /> : null}
                </button>
            );
        }

        if (readOnly) {
            return (
                <div
                    className={`flex items-center gap-1.5 rounded-md border bg-gray-50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 ${
                        mobile ? "h-10 px-2.5 text-xs" : "h-10 px-3 text-xs"
                    }`}
                    title={t("Read-only mode")}
                >
                    <Info className="w-3.5 h-3.5" />
                    <span>{t("Read-only mode")}</span>
                </div>
            );
        }

        if (isChatOwner && chat?._id) {
            return (
                <ShareButton
                    entityType="chat"
                    entityId={chat._id}
                    label={t("Share")}
                    showLabel={!mobile}
                    size="sm"
                    variant="ghost"
                    className={`${headerActionClassName} text-xs`}
                />
            );
        }

        return null;
    };

    const renderOverflowMenu = () => {
        const menuItemClassName =
            "flex min-h-10 w-full items-center rounded-sm px-2 py-1.5 text-start text-sm text-gray-800 outline-none transition-colors hover:bg-gray-100 focus:bg-gray-100 disabled:pointer-events-none disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-700 dark:focus:bg-gray-700";

        return (
            <div ref={overflowMenuRef} className="relative inline-flex">
                <button
                    type="button"
                    className={`flex items-center justify-center transition-colors ${headerActionClassName}`}
                    aria-label={t("More actions")}
                    title={t("More actions")}
                    aria-haspopup="menu"
                    aria-expanded={overflowMenuOpen}
                    aria-controls={
                        overflowMenuOpen ? overflowMenuId : undefined
                    }
                    onClick={() => setOverflowMenuOpen((open) => !open)}
                >
                    <MoreHorizontal className="h-4 w-4" />
                </button>
                {overflowMenuOpen ? (
                    <div
                        id={overflowMenuId}
                        role="menu"
                        className="absolute end-0 top-full z-50 mt-2 min-w-[10rem] overflow-hidden rounded-xl border border-gray-200 bg-white p-1 text-gray-950 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                    >
                        <button
                            type="button"
                            role="menuitem"
                            className={menuItemClassName}
                            onClick={() => {
                                setOverflowMenuOpen(false);
                                handleCanvasToggle();
                            }}
                        >
                            {canvasContent && canvasVisible
                                ? t("Hide Canvas")
                                : t("Show Canvas")}
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            disabled={!hasMessages}
                            className={menuItemClassName}
                            onClick={() => {
                                setOverflowMenuOpen(false);
                                handleExportActiveChat();
                            }}
                        >
                            {t("Export")}
                        </button>
                        {publicChatOwner ? (
                            <button
                                type="button"
                                role="menuitem"
                                className={menuItemClassName}
                                onClick={() => {
                                    setOverflowMenuOpen(false);
                                    setShowSharedByDialog(true);
                                }}
                            >
                                {t("Shared chat")}
                            </button>
                        ) : null}
                        <div
                            aria-hidden="true"
                            className="-mx-1 my-1 h-px bg-gray-100 dark:bg-gray-700"
                        />
                        <button
                            type="button"
                            role="menuitem"
                            disabled={readOnly || !!publicChatOwner}
                            className={`${menuItemClassName} text-red-600 hover:text-red-600 focus:text-red-600 dark:text-red-400 dark:hover:text-red-400 dark:focus:text-red-400`}
                            onClick={() => {
                                setOverflowMenuOpen(false);
                                setShowDeleteConfirm(true);
                            }}
                        >
                            {t("Clear this chat")}
                        </button>
                    </div>
                ) : null}
            </div>
        );
    };

    const chatHeader = (
        <div
            data-chat-header
            dir={direction}
            className={
                appHeader
                    ? "contents sm:flex sm:min-w-0 sm:items-center sm:gap-x-3"
                    : "-mx-3 flex min-h-16 shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2 lg:-mx-4 lg:px-4 dark:border-gray-700"
            }
        >
            <div className="col-start-2 row-start-1 flex min-w-0 items-center gap-1 sm:gap-2">
                <div
                    data-chat-presence
                    className="relative flex h-12 w-9 shrink-0 items-center justify-center sm:w-[50px]"
                >
                    {selectedEntity ? (
                        <ChatEntityIcon entity={selectedEntity} size="chat" />
                    ) : null}
                </div>
                {renderEntityControl()}
            </div>
            <div className="col-span-2 col-start-2 row-start-2 flex min-w-0 items-center gap-0.5 sm:gap-1">
                <ChatTopMenu
                    displayState={isMobile ? "docked" : "full"}
                    buttonClassName={headerActionClassName}
                    readOnly={readOnly || !!publicChatOwner}
                    chat={chat}
                    contextId={user?.contextId}
                    contextKey={user?.contextKey}
                    updateChatHook={updateChatHook}
                />
                <ActiveToolsList
                    displayState="full"
                    showLabel={!isMobile}
                    buttonClassName={headerActionClassName}
                />
                {renderSharedStatus({ mobile: isMobile })}
                {renderOverflowMenu()}
            </div>
        </div>
    );

    return (
        <ChatActivityProvider
            chatId={chat?._id || urlChatId}
            entityId={effectiveSelectedEntityId}
        >
            <div className="flex h-full min-h-0 flex-col gap-3">
                <AppHeaderPortal>{chatHeader}</AppHeaderPortal>
                <ChatTeamActivity
                    chatId={chat?._id || urlChatId}
                    onPreview={previewTeamFile}
                    enabled={
                        !!isChatOwner &&
                        !readOnly &&
                        !publicChatOwner &&
                        (!urlChatId || String(chat?._id) === String(urlChatId))
                    }
                />
                {/* Mobile: Full-screen overlay, Desktop: Side-by-side */}
                <TabContentLoader
                    loading={appletCanvas.isOpening}
                    error={appletCanvas.error}
                    onRetry={appletCanvas.retry}
                    loadingLabel={t("Opening applet...")}
                    retryLabel={t("Retry")}
                >
                    {isMobile ? (
                        <div
                            className="grow overflow-hidden flex flex-col relative"
                            onTouchStart={onTouchStart}
                            onTouchMove={onTouchMove}
                            onTouchEnd={onTouchEnd}
                        >
                            {canvasContent && (
                                <div className="mb-4">
                                    <MobileTabBar
                                        canvasVisible={canvasVisible}
                                        canvasContent={canvasContent}
                                    />
                                </div>
                            )}
                            {/* Always render both components but hide/show with CSS to keep them mounted */}
                            {canvasContent && (
                                <div
                                    className={`flex-1 overflow-hidden relative ${
                                        canvasVisible ? "" : "hidden"
                                    }`}
                                >
                                    <Canvas
                                        chatId={activeChatId}
                                        selectedEntityId={
                                            effectiveSelectedEntityId
                                        }
                                    />
                                </div>
                            )}
                            <div
                                data-testid="main-chat-content"
                                className={`flex-1 overflow-hidden relative ${
                                    canvasContent && canvasVisible
                                        ? "hidden"
                                        : ""
                                }`}
                            >
                                <ChatContent
                                    key={chatContentInstanceKey}
                                    viewingChat={viewingChat}
                                    chat={chat}
                                    urlChatId={
                                        urlChatId || pinnedActiveChatId || null
                                    }
                                    instantOnly={instantOnly}
                                    streamingEnabled={user.streamingEnabled}
                                    selectedEntityId={effectiveSelectedEntityId}
                                    entities={entities}
                                    entityIconSize="lg"
                                    onCopyAndContinue={
                                        readOnly ? handleCopyChat : undefined
                                    }
                                    copyInProgress={addChat.isPending}
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="grow overflow-hidden flex gap-3">
                            <div className="flex-1 overflow-auto">
                                <ChatContent
                                    key={chatContentInstanceKey}
                                    viewingChat={viewingChat}
                                    chat={chat}
                                    urlChatId={
                                        urlChatId || pinnedActiveChatId || null
                                    }
                                    instantOnly={instantOnly}
                                    streamingEnabled={user.streamingEnabled}
                                    selectedEntityId={effectiveSelectedEntityId}
                                    entities={entities}
                                    entityIconSize="lg"
                                    onCopyAndContinue={
                                        readOnly ? handleCopyChat : undefined
                                    }
                                    copyInProgress={addChat.isPending}
                                />
                            </div>
                            {canvasContent && canvasVisible && (
                                <div
                                    className="flex-shrink-0 min-w-0 relative"
                                    style={{
                                        width:
                                            canvasWidth !== null
                                                ? `${canvasWidth}%`
                                                : "50%",
                                        minWidth: "300px",
                                    }}
                                >
                                    <Canvas
                                        chatId={activeChatId}
                                        selectedEntityId={
                                            effectiveSelectedEntityId
                                        }
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </TabContentLoader>
                <AlertDialog
                    open={showDeleteConfirm}
                    onOpenChange={setShowDeleteConfirm}
                >
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>
                                {t("Clear Chat?")}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                                {t(
                                    "Are you sure you want to clear this chat? This action cannot be undone.",
                                )}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
                            <AlertDialogAction
                                autoFocus
                                onClick={() => {
                                    handleDelete();
                                    setShowDeleteConfirm(false);
                                }}
                            >
                                {t("Clear")}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>

                <Dialog
                    open={showSharedByDialog}
                    onOpenChange={setShowSharedByDialog}
                >
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{t("Shared Chat")}</DialogTitle>
                            <DialogDescription>
                                {t("This chat was shared by")}{" "}
                                <span className="font-semibold">
                                    {publicChatOwner?.name ||
                                        publicChatOwner?.username ||
                                        t("Unknown")}
                                </span>{" "}
                                {t(
                                    "and is read only. You can read it but cannot change it.",
                                )}
                                <br />
                                <br />
                                {t(
                                    "You can make a copy of this chat if you'd like to continue it.",
                                )}{" "}
                                {t(
                                    "This will not give you access to the files used in the shared chat.",
                                )}
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                            <Button
                                variant="outline"
                                onClick={() => setShowSharedByDialog(false)}
                            >
                                {t("Close")}
                            </Button>
                            <Button
                                onClick={handleCopyChat}
                                disabled={addChat.isPending}
                                className="flex items-center gap-2"
                            >
                                <Copy className="w-4 h-4" />
                                {addChat.isPending
                                    ? t("Copying...")
                                    : t("Copy and continue")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </ChatActivityProvider>
    );
}

export default Chat;
