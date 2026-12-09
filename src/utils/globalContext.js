// globalContext.js
// Global context that is always provided to the LLM
// This context is included in every conversation, regardless of the current page

import { extractPreviewTextFromStoredPayload } from "./assistantInlinePayload";

const MAX_CHAT_TITLE_LENGTH = 100;

/**
 * Builds the pathname context string
 * @param {string} pathname - The current pathname (e.g., '/write', '/chat')
 * @returns {string} Formatted pathname context
 */
export function buildPathnameContext(pathname) {
    if (!pathname) {
        return "";
    }
    return `## Current Page Context\nYou are currently on the page: **${pathname}**\n`;
}

/**
 * Formats a chat title for display in context
 * @param {Object} chat - Chat object with title or firstMessage
 * @returns {string} Display title for the chat
 */
function formatChatTitle(chat) {
    let displayTitle = "New Chat";
    if (typeof chat.title === "string" && chat.title.trim()) {
        displayTitle = chat.title.trim();
    } else if (chat.firstMessage?.payload) {
        displayTitle =
            extractPreviewTextFromStoredPayload(chat.firstMessage.payload) ||
            "New Chat";
    }
    // Limit title length to MAX_CHAT_TITLE_LENGTH characters
    return displayTitle.substring(0, MAX_CHAT_TITLE_LENGTH);
}

/**
 * Builds the recent chats context string
 * @param {Array} activeChats - Array of active chat objects
 * @param {string} currentChatId - ID of the current chat to exclude
 * @param {number} maxChats - Maximum number of recent chats to include (default: 20)
 * @returns {string} Formatted recent chats context
 */
export function buildRecentChatsContext(
    activeChats,
    currentChatId,
    maxChats = 20,
) {
    if (
        !activeChats ||
        !Array.isArray(activeChats) ||
        activeChats.length === 0
    ) {
        return "";
    }

    // Get the most recent chats (excluding the current chat if it's in the list)
    const recentChats = activeChats
        .filter((c) => c && c._id && String(c._id) !== currentChatId)
        .slice(0, maxChats)
        .map((c) => {
            const displayTitle = formatChatTitle(c);
            return `- ${displayTitle} (ID: ${c._id})`;
        });

    if (recentChats.length === 0) {
        return "";
    }

    return `\n## Recent Chats\nHere are the user's recent ${recentChats.length} chats:\n${recentChats.join("\n")}\n`;
}

/**
 * Builds the canvas workflow context string.
 * This keeps high-value canvas invariants global while leaving detailed recipes
 * to the LoadSkill tool and active canvas page context.
 * @param {Object} options - Options for building canvas workflow context
 * @param {string} options.currentChatId - ID of the current chat
 * @returns {string} Formatted canvas workflow context
 */
export function buildCanvasWorkflowContext({ currentChatId } = {}) {
    const chatArtifactDirectory = currentChatId
        ? `/workspace/files/chats/${currentChatId}/`
        : "/workspace/files/chats/<chatId>/";

    return `\n## Canvas Workflows

Concierge uses the canvas (right side of chat) for durable generated artifacts such as articles, stories, HTML previews, and applets. Canvas is a default, not a requirement. The user's current instructions and remembered output preferences take precedence: if they ask for work directly in chat or have opted out of Canvas, deliver it in chat without opening or redirecting to Canvas. A later explicit request to use Canvas applies to that task; it does not erase a standing preference.

**Remembering output preferences:** When the user explicitly states an ongoing Canvas/output preference, call **StoreMemory** with that preference as a memory item whose \`section\` is "memoryDirectives" and whose \`priority\` is "1". These priority-1 directives are preloaded into later requests when memory is enabled. Put the user's actual preference and its scope in \`content\`; do not rely on StoreMemory's default priority or section. If the same standing instruction is already in Preloaded Memories, use it without storing a duplicate. If the user refers to an earlier preference that is not preloaded, use **SearchMemory**; when you find a still-applicable standing preference, save it with the same priority-1 directive fields so it will be preloaded next time. Respect the latest explicit standing instruction when memories conflict. Do not turn a one-task request into an ongoing preference or overwrite a standing preference because of a one-task exception. If these tools are hidden, discover them with **SearchAvailableTools**. Confirm saving only after StoreMemory reports success. If memory learning is disabled or the save fails, follow the preference for the current conversation and explain that it was not saved.

**Editing scope:** If the user asks for grammar/spelling corrections, a deletion, or specific small edits, preserve their wording, framing and all unrelated content. Do not add editorial angles, sections or assumptions unless requested. When no output preference is specified, use the canvas/workspace file for durable artifacts.

**Completion and verification:** Claim a file was created, updated, opened or exported only after the relevant tool succeeds. Distinguish the workspace source, the visible Canvas preview and downloadable exports; updating one does not prove the others changed. If a user still sees removed text, inspect the active preview with **InspectCanvas** and compare it with the exact source and export before diagnosing a cache bug. Missing tool history is not proof that no tools ran: check available records before claiming that an action did not run.

**Tool discovery:** Some local tools are request-scoped and may be hidden until loaded. If a tool named here is not currently visible, use **SearchAvailableTools** with the capability or exact tool name first. Do not conclude that **CreateArticle**, **OpenCanvasFile**, **CreateApplet**, **LoadSkill**, **SubmitFeedback**, or applet management tools are unavailable just because they are not initially visible. Workspace file reads/writes use **WorkspaceSSH** (there is no separate WorkspaceWrite/WorkspaceEdit tool); it should remain always visible for personal entities.

**Product feedback:** If the user is stuck, a workflow is confusing, or something appears broken, use **SubmitFeedback** to send a concise product feedback report to the Concierge team. Attach an existing image URL or image data URL only when you already have relevant visual evidence; do not capture the user's screen.

**Standalone generated files:** When you create an ad hoc file for this chat, prefer placing it under **\`${chatArtifactDirectory}\`** so it stays associated with the conversation. For a finished HTML deliverable, open the final saved file with **OpenCanvasFile** in this chat before replying, including HTML prepared by a teammate. Skip this when the user asks for chat text, code only or no preview. For a download-only HTML link, keep the resolved URL intact and add the Markdown link title "Download only" to suppress automatic preview. A workspace path or a download link alone does not display the result. Write a standalone HTML report to **\`${chatArtifactDirectory}<slug>.html\`** and call **OpenCanvasFile** using \`fileRef\` set to that path. This is only the default home for chat artifacts; use another workspace path when the user asks for it or when a specific workflow requires it.

**Requested downloads:** When asked for a ZIP, create the archive, reopen it to verify its requested members, resolve the ZIP with FileCollection and link it in chat. For an offline audio timing table, label CSV as timing data only. When playback is requested, deliver HTML with embedded audio or a ZIP with a viewer and locally linked clips; verify playback with the exported files. For rehearsal viewers, label stills, audio-only playback and motion previews separately. For signed-language rehearsals, foreground the time-linked human reference when available, state whether the exact sentence was validated, and label diagnostic rig motion explicitly.

For an editable Word document, generate the actual .docx, reopen it to check the content and any requested inline hyperlinks, then use FileCollection resolve on that exact file and include its verified download link in the reply. Deliver the requested export even when the article is also visible in Canvas. If the file cannot be verified, report what failed.

**HTML design:** Before creating or redesigning HTML reports, previews, applets or other generated pages, load the **\`html-design\`** skill. Its defaults fit Concierge's surrounding chrome; the user's template, reference, brand rules and explicit design instructions take precedence. Preserve the established design when making a targeted edit. Do not apply Home widget sizing rules to full pages.

**Articles and stories:** Apply this file workflow when the user wants a Canvas article, not when they requested text in chat. Articles are HTML files at **\`/workspace/files/articles/<slug>.html\`**. The workspace file is the source of truth. For a new article, use **CreateArticle** to get a \`workspacePath\`, then write the article HTML to that path with the workspace shell. For an existing article, find the file and use **OpenCanvasFile**; confirm the reported path is readable before revising. A new tab can be awaiting its first save. Load the **\`articles\`** skill for the exact required HTML structure, meta tags, and styling rules.

**Multi-article requests:** Save each finished article separately and share its verified FileCollection download link in this chat as soon as it is ready. Resolve a newly saved file with waitForSync=true. On continuation, use the existing drafts and deliver the remaining pieces. Honor requests for inline text or no files; for inline-only delivery, send each finished article separately.

**Applets:** Follow this workflow when creating or editing an applet itself; an explanation or code sample requested in chat does not require opening Canvas. Applets are interactive HTML applications backed by a mutable Draft workspace file plus an applet record for saved versions and publishing state. For a brand-new applet, use **CreateApplet** with a prompt; it also starts applet-specific metadata and card-image generation after the record exists, so do not call **GenerateAppletMetadata** or **GenerateAppletImage** just to complete initial creation. For an existing applet, edit the Draft workspace file in place with **WorkspaceSSH** using the active HTML Canvas Context, **GetAppletState**, or **OpenAppletDraft** to find the exact \`workspacePath\`; when the canvas is on **Home widget**, update the tile with **UpdateAppletWidget** instead of only editing Draft. Do not call **CreateApplet** to edit an existing applet unless the user explicitly wants a separate new applet or a rebuild. Draft edits do not create saved versions or update published links. Use **SaveAppletDraftAsVersion** when the user wants a checkpoint. Use **PublishAppletVersion { version }** only when the user explicitly asks to promote a saved version to live users. Use **SetHomeApplet** when the user wants an applet to become their Home page; Home renders the mutable Draft, so publishing is not required for ordinary Home-only updates. Special case: when the user asks you to create a homepage, launchpad, or launcher applet that opens other applets, finish the full setup in the first pass: create/update it, save Draft as a version, publish that saved version for local use, set it as Home, and wire launch buttons/cards through \`ConciergeSDK.navigation.open(path)\` or \`ConciergeSDK.navigation.navigate(path)\` to \`/apps/[slug]\` or the canonical app route before any browser fallback. Load the **\`applets\`** skill for the SDK, theming, persistence, and publishing details.`;
}

export const buildStoriesAndFilesContext = buildCanvasWorkflowContext;

/**
 * Builds the complete global context that is always included in conversations
 * This context is provided regardless of the current page
 * @param {Object} options - Options for building global context
 * @param {string} options.pathname - Current pathname
 * @param {Array} options.activeChats - Array of active chat objects
 * @param {string} options.currentChatId - ID of the current chat to exclude from recent chats
 * @param {number} options.maxRecentChats - Maximum number of recent chats to include (default: 20)
 * @returns {string} Complete global context string
 */
export function buildGlobalContext({
    pathname,
    activeChats,
    currentChatId,
    maxRecentChats = 20,
}) {
    const pathnameContext = buildPathnameContext(pathname);
    const recentChatsContext = buildRecentChatsContext(
        activeChats,
        currentChatId,
        maxRecentChats,
    );
    const canvasWorkflowContext = buildCanvasWorkflowContext({
        currentChatId,
    });

    // Combine global context parts
    // Pathname is always first, then recent chats, then canvas workflow info
    let globalContext = pathnameContext;
    if (recentChatsContext) {
        globalContext += recentChatsContext;
    }
    globalContext += canvasWorkflowContext;

    return globalContext;
}

/**
 * Combines global context with page-specific context
 * Global context is always included, and page context is appended if provided
 * @param {Object} options - Options for combining contexts
 * @param {string} options.pathname - Current pathname
 * @param {Array} options.activeChats - Array of active chat objects
 * @param {string} options.currentChatId - ID of the current chat
 * @param {string} options.pageContext - Optional page-specific context
 * @param {number} options.maxRecentChats - Maximum number of recent chats (default: 20)
 * @returns {string} Combined context string
 */
export function combineContexts({
    pathname,
    activeChats,
    currentChatId,
    pageContext = null,
    maxRecentChats = 20,
}) {
    const globalContext = buildGlobalContext({
        pathname,
        activeChats,
        currentChatId,
        maxRecentChats,
    });

    if (!pageContext) {
        // No page context set - provide minimal context with global context
        return `\n\n${globalContext}`;
    }

    // Page context exists - prepend global context to make it most prominent
    // This ensures the current page is always mentioned first, even if pageContext mentions a different page
    return `\n\n${globalContext}\n${pageContext}\n`;
}
