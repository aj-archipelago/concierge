import { marked } from "marked";
import { parseAssistantPayloadItem } from "./assistantInlinePayload";
import { getChatArtifactDownloadUrl } from "./fileDownloadUtils";

// Only a delivered link to this chat's own HTML qualifies. Examples in code,
// tool output, sources in other chats and explicit downloads stay in the reply.
export function deliveredChatHtmlPath(payload, chatId) {
    if (!/^[a-f0-9]{24}$/i.test(chatId)) return null;
    const prefix = `/workspace/files/chats/${chatId}/`;
    const parts = Array.isArray(payload) ? payload : [payload];
    for (const part of parts) {
        const item = parseAssistantPayloadItem(part);
        const text = item ? (item.type === "text" ? item.text : null) : part;
        if (typeof text !== "string" || !/\.html?\b/i.test(text)) continue;
        let result = null;
        marked.walkTokens(marked.lexer(text), (token) => {
            if (
                result ||
                token.type !== "link" ||
                token.title === "Download only"
            )
                return;
            try {
                let path = token.href;
                if (!path.startsWith(prefix)) {
                    const url = new URL(path);
                    if (getChatArtifactDownloadUrl(path) === path) return;
                    path =
                        "/workspace/files/" +
                        url.pathname.split("/").slice(2).join("/");
                }
                path = decodeURIComponent(path.split(/[?#]/)[0]);
                if (
                    path.startsWith(prefix) &&
                    /\.html?$/i.test(path) &&
                    !path.includes("\\") &&
                    !path.split("/").some((p) => p === "." || p === "..")
                )
                    result = path;
            } catch {
                /* Ordinary links and invalid escapes are not artifacts. */
            }
        });
        if (result) return result;
    }
    return null;
}
