import { getTextProxyUrl } from "./proxyUrl";
import { openCanvas, setActiveCanvasChat } from "@/src/stores/chatSlice";

export function toAppletIdString(value) {
    if (!value) return null;
    if (typeof value === "object" && value._id) return String(value._id);
    return String(value);
}

export async function resolveAppletHtml(resolvedApplet) {
    if (resolvedApplet.filePath) {
        const response = await fetch(getTextProxyUrl(resolvedApplet.filePath), {
            cache: "no-store",
        });
        if (!response.ok) {
            throw new Error(`Failed to fetch applet: ${response.status}`);
        }
        return response.text();
    }
    if (resolvedApplet.html) {
        return resolvedApplet.html;
    }
    const versions = resolvedApplet.htmlVersions;
    if (Array.isArray(versions) && versions.length > 0) {
        return versions[versions.length - 1].content || "";
    }
    return "";
}

export async function loadCanvasApplet(
    appletId,
    { viewMode = "draft", requireEditor = false, t = (key) => key } = {},
) {
    const response = await fetch(
        `/api/canvas-applets/${encodeURIComponent(appletId)}`,
        { cache: "no-store" },
    );
    if (!response.ok)
        throw new Error(t("Couldn't load this app. Please try again."));
    const applet = await response.json();
    if (
        requireEditor &&
        applet.isOwner !== true &&
        applet.shareRole !== "editor"
    ) {
        throw new Error(t("You no longer have permission to edit this app."));
    }
    const versionIndex = applet.htmlVersions?.length
        ? applet.htmlVersions.length - 1
        : null;
    const viewingVersion = !applet.filePath && versionIndex != null;
    const htmlContent = viewingVersion
        ? applet.htmlVersions[versionIndex].content
        : await resolveAppletHtml(applet);
    if (!htmlContent)
        throw new Error(t("This applet has no runnable version."));
    const title = applet.name || t("Untitled Applet");
    return {
        type: "html",
        title,
        filename: /\.html$/i.test(title) ? title : `${title}.html`,
        htmlContent,
        url: applet.filePath || undefined,
        appletId: String(applet._id),
        workspacePath: applet.workspacePath || null,
        fileHash: applet.fileHash || null,
        blobPath: applet.fileBlobPath || null,
        appletViewMode: viewMode === "widget" ? "widget" : "full",
        appletIsViewingDraft: !viewingVersion,
        appletActiveVersionIndex: viewingVersion ? versionIndex : null,
        appletActiveVersionNumber: viewingVersion ? versionIndex + 1 : null,
    };
}

export async function openAppletDiscussionInChat({
    appletId,
    viewMode = "draft",
    router,
    queryClient,
    t = (key) => key,
}) {
    const id = toAppletIdString(appletId);
    if (!id)
        throw new Error(
            t("Couldn't open the app discussion. Please try again."),
        );
    const response = await fetch(
        `/api/canvas-applets/${encodeURIComponent(id)}/discussion`,
        { method: "POST" },
    );
    if (!response.ok) {
        throw new Error(
            t(
                response.status === 403
                    ? "You no longer have permission to edit this app."
                    : "Couldn't open the app discussion. Please try again.",
            ),
        );
    }
    const { chatId } = await response.json();
    if (!chatId)
        throw new Error(
            t("Couldn't open the app discussion. Please try again."),
        );
    for (const key of [
        ["chat", chatId],
        ["chats"],
        ["activeChats"],
        ["totalChatCount"],
        ["searchChats"],
    ]) {
        void queryClient?.invalidateQueries({ queryKey: key });
    }
    const query = new URLSearchParams({
        openCanvasApplet: id,
        appletView: viewMode === "widget" ? "widget" : "full",
        appletDiscussion: "1",
    });
    router.push(`/chat/${encodeURIComponent(chatId)}?${query}`);
    return chatId;
}

export async function openCanvasAppletInChat({
    appletId,
    fallbackApplet = null,
    addChat,
    dispatch,
    router,
    t = (key) => key,
}) {
    const id = toAppletIdString(appletId);
    if (!id) {
        throw new Error("Missing applet id");
    }

    let resolvedApplet = fallbackApplet || {};
    const appletRes = await fetch(`/api/canvas-applets/${id}`);
    if (appletRes.ok) {
        resolvedApplet = await appletRes.json();
    } else if (!resolvedApplet.filePath) {
        const error = new Error(`Failed to fetch applet: ${appletRes.status}`);
        error.status = appletRes.status;
        throw error;
    }

    if (
        resolvedApplet.isOwner === true ||
        resolvedApplet.shareRole === "editor"
    ) {
        return openAppletDiscussionInChat({ appletId: id, router, t });
    }

    const htmlContent = await resolveAppletHtml(resolvedApplet);
    if (!htmlContent) {
        const error = new Error("Applet has no HTML content");
        error.status = 404;
        throw error;
    }

    const title =
        resolvedApplet.name || fallbackApplet?.name || t("Untitled Applet");
    const chat = await addChat.mutateAsync({
        messages: [],
        title,
    });
    const chatId = toAppletIdString(chat?._id);
    if (!chatId) {
        throw new Error("Chat creation returned no id");
    }

    dispatch(setActiveCanvasChat(chatId));
    dispatch(
        openCanvas({
            type: "html",
            title,
            htmlContent,
            url: resolvedApplet.filePath || undefined,
            appletId: id,
            workspacePath: resolvedApplet.workspacePath || null,
            fileHash: resolvedApplet.fileHash || null,
            blobPath: resolvedApplet.fileBlobPath || null,
        }),
    );

    router.push(`/chat/${chatId}`);
    return chatId;
}
