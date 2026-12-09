import { NextResponse } from "next/server";
import { getClient } from "../utils/cortex-client.js";
import { getCurrentUser } from "../utils/auth";
import { buildWorkspacePromptVariables } from "../utils/llm-file-utils.js";
import { executeRunWorkspacePrompt } from "../utils/run-workspace-prompt.js";
import { listAppletRegistry } from "../canvas-applets/registry";
import {
    APPLET_IDEA_RECIPES,
    HOME_PAGE_RECIPES,
    selectAppletIdeaRecipes,
    selectHomePageRecipes,
} from "../../../src/content/homePageRecipes.js";

const UNSUPPORTED_LIVE_FEED_RE =
    /\b(?:real-?time\s+newsroom\s+analytics|live\s+(?:audience\s+)?metrics|live\s+weather\s+api|outlook\s+calendar\s+sync|live\s+stock\s+ticker)\b/i;

function normalizePersonalizedSuggestions(parsed, { scope = "home" } = {}) {
    if (!Array.isArray(parsed)) return null;

    const recipes =
        scope === "applet" ? APPLET_IDEA_RECIPES : HOME_PAGE_RECIPES;
    const selectRecipes =
        scope === "applet" ? selectAppletIdeaRecipes : selectHomePageRecipes;

    // Backwards-compatible support if the model returns catalog recipe IDs.
    const recipeIds = new Set(recipes.map((recipe) => recipe.id));
    if (
        parsed.length > 0 &&
        parsed.every((item) => typeof item === "string" && recipeIds.has(item))
    ) {
        return selectRecipes(parsed, 4).map((recipe) => recipe.prompt);
    }

    const customPrompts = [];
    const seen = new Set();
    for (const item of parsed) {
        const text =
            typeof item === "string"
                ? item.trim()
                : typeof item?.prompt === "string"
                  ? item.prompt.trim()
                  : "";
        if (!text) continue;
        // If a known recipe ID was mixed into an array, map it cleanly.
        if (recipeIds.has(text)) {
            const recipePrompt = recipes.find((r) => r.id === text)?.prompt;
            if (recipePrompt && !seen.has(recipePrompt.toLowerCase())) {
                seen.add(recipePrompt.toLowerCase());
                customPrompts.push(recipePrompt);
            }
            continue;
        }
        if (
            text.length < 18 ||
            text.length > 170 ||
            UNSUPPORTED_LIVE_FEED_RE.test(text)
        ) {
            continue;
        }
        const key = text.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        customPrompts.push(text);
        if (customPrompts.length >= 4) break;
    }

    if (customPrompts.length === 0) return null;
    const fallbacks = selectRecipes([], 8).map((r) => r.prompt);
    for (const fallback of fallbacks) {
        if (customPrompts.length >= 4) break;
        if (!seen.has(fallback.toLowerCase())) {
            seen.add(fallback.toLowerCase());
            customPrompts.push(fallback);
        }
    }
    return customPrompts.slice(0, 4);
}

export async function GET(request) {
    const user = await getCurrentUser();
    if (!user?._id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request?.url
        ? new URL(request.url).searchParams
        : null;
    const language = searchParams?.get("language") === "ar" ? "ar" : "en";
    const scope = searchParams?.get("scope") === "applet" ? "applet" : "home";
    const isAppletScope = scope === "applet";
    const recipes = isAppletScope ? APPLET_IDEA_RECIPES : HOME_PAGE_RECIPES;
    const selectRecipes = isAppletScope
        ? selectAppletIdeaRecipes
        : selectHomePageRecipes;

    let suggestions = null;
    try {
        const { applets } = await listAppletRegistry(user);
        const appContext = (applets || [])
            .filter((a) => a.version === 2)
            .slice(0, 10)
            .map((a) => ({
                name: a.name,
                description: a.app?.description || undefined,
                tags: Array.isArray(a.app?.tags)
                    ? a.app.tags.slice(0, 4)
                    : undefined,
            }))
            .filter((a) => a.name);
        const systemPrompt = isAppletScope
            ? `You inspire users to dream up interactive apps in Concierge — an AI-powered creative dreamscape.
Craft 4 vivid, concise, one-sentence app ideas (45–130 characters each) tailored to this user's interests and existing apps in ${language === "ar" ? "Arabic" : "English"}.
Make them feel imaginative, tactile, and inspiring — NOT generic school worksheets or dry corporate boilerplate!
Include a delightful mix of interactive visual worlds, creative studios, playful micro-tools, and practical AI/data workflows powered by real browser craft (Canvas/SVG/Web Audio/animations), pasted/uploaded inputs, ConciergeSDK.models.executePrompt, ConciergeSDK.agent.chat, ConciergeSDK.media, or ConciergeSDK.data.
Never suggest unverified live third-party feeds (no live newsroom analytics, weather APIs, or external calendar sync).
Return ONLY a JSON array of 4 strings.`
            : `You inspire users to imagine a magical, personal custom Home page in Concierge — an AI-powered creative dreamscape.
Craft 4 vivid, concise, one-sentence Home page ideas (45–130 characters each) tailored to this user's interests and existing apps in ${language === "ar" ? "Arabic" : "English"}.
Make them feel imaginative, tactile, and inspiring — NOT dry corporate boilerplate!
Include a delightful mix:
- 1–2 atmospheric or interactive visual launchers/worlds that open Concierge spaces (Chat, Write, Media, Files, Applets) or the user's own apps via ConciergeSDK.navigation.open()
- 2–3 creative, playful, or deeply useful AI/visual studios powered by real browser creativity (Canvas/SVG/animations), pasted/uploaded inputs, ConciergeSDK.models.executePrompt, ConciergeSDK.agent.chat, ConciergeSDK.media, or ConciergeSDK.data.
Never suggest unverified live third-party feeds (no live newsroom analytics, weather APIs, or external calendar sync).
Return ONLY a JSON array of 4 strings.`;
        const variables = await buildWorkspacePromptVariables({
            systemPrompt,
            prompt: JSON.stringify({
                language,
                scope,
                assistantName: user.aiName || "Concierge",
                existingApps: appContext,
                inspirations: recipes.map((r) => r.prompt),
            }),
            includeUserGlobal: true,
            userContextId: user.contextId || null,
            userContextKey: user.contextKey || null,
        });
        const { response } = await executeRunWorkspacePrompt({
            graphqlClient: getClient(),
            variables,
            fetchPolicy: "no-cache",
        });
        const raw = response?.data?.run_workspace_prompt?.result;
        const parsed = JSON.parse(
            raw
                ?.trim()
                .replace(/^```(?:json)?\s*/i, "")
                .replace(/\s*```$/i, ""),
        );
        suggestions = normalizePersonalizedSuggestions(parsed, { scope });
    } catch {
        // Personalization is optional. Always offer wondrous curated inspirations.
    }
    return NextResponse.json({
        suggestions:
            suggestions || selectRecipes([], 4).map((recipe) => recipe.prompt),
    });
}
