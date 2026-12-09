import { NextResponse } from "next/server";
import { getClient } from "./cortex-client.js";
import { getCurrentUser } from "./auth";
import config from "../../../config";
import { ensureAppletSdkScript } from "../../../src/utils/appletSdkUtils.js";
import { APPLETS_HTML_GENERATION_GUIDE } from "../../../src/utils/skills.js";
import { APPLET_API_SELECTION } from "../../../src/content/appletApiSelection.js";
import { reviewAppletApis } from "../../../src/utils/appletApiReview.js";
import { HTML_CITATION_RULES } from "../../../src/utils/htmlCitationRules.js";
import { reviewHtmlCitations } from "./html-citation-review.js";
import {
    HOME_WIDGET_FORM_FACTOR_RULES,
    HOME_WIDGET_IMAGERY_RULES,
    HOME_WIDGET_USER_REMINDER,
} from "../../../src/utils/homeWidgetCraft.js";
import {
    DEFAULT_APPLET_GENERATION_MODEL,
    DEFAULT_APPLET_REASONING_EFFORT,
} from "./applet-model";
import { reviewHomePageFeasibility } from "./home-page-feasibility.js";
import { listAppletRegistry } from "../canvas-applets/registry";
import { CONCIERGE_HOME_MENU_ROUTES } from "../../../src/content/homePageRecipes.js";
import {
    executeRunWorkspacePrompt,
    RUN_WORKSPACE_PROMPT_PATHWAY,
} from "./run-workspace-prompt.js";
import {
    createGraphqlProgressSseResponse,
    extractTextFromProgressData,
} from "./graphql-progress-sse.js";

function postProcessHtml(html) {
    if (!html) return html;

    let result = html
        .replace(/^```html?\s*\n?/i, "")
        .replace(/\n?```\s*$/i, "")
        .trim();

    const tailwindScript =
        '<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>';
    if (!result.includes("@tailwindcss/browser")) {
        result = result.replace(/(<head[^>]*>)/i, `$1\n    ${tailwindScript}`);
    }

    return ensureAppletSdkScript(result);
}

function getAppletGenerationAttempts(models) {
    if (models.length > 1) {
        return models;
    }

    return models[0] ? [models[0], models[0]] : [];
}

const MAX_CURRENT_HTML_CHARS = 80000;
const MAX_WIDGET_CURRENT_HTML_CHARS = 40000;
const APPLET_GENERATION_REASONING_EFFORT = DEFAULT_APPLET_REASONING_EFFORT;
const MAX_SCREENSHOT_CHARS = 1800000;
const SCREENSHOT_HINT =
    "A screenshot or labeled contact sheet of the widget is attached. Inspect the rendered hierarchy, contrast, clipping, control reachability, theme and language behavior. Repair what the image shows while preserving the applet functionality.";

function normalizeScreenshotDataUrl(screenshot) {
    if (typeof screenshot !== "string") return "";
    const trimmed = screenshot.trim();
    if (!/^data:image\/(?:jpeg|jpg|png|webp);base64,/i.test(trimmed)) {
        return "";
    }
    if (trimmed.length > MAX_SCREENSHOT_CHARS) return "";
    return trimmed;
}

function compactCurrentHtml(html, { isHomeWidget } = {}) {
    const trimmed = typeof html === "string" ? html.trim() : "";
    if (!trimmed) return "";

    const compacted = trimmed
        .replace(/src="data:[^"]{500,}"/gi, 'src=""')
        .replace(/url\(\s*['"]?data:[^)]{500,}['"]?\s*\)/gi, "url()");

    const maxChars = isHomeWidget
        ? MAX_WIDGET_CURRENT_HTML_CHARS
        : MAX_CURRENT_HTML_CHARS;
    if (compacted.length > maxChars) {
        return `${compacted.slice(0, maxChars)}\n<!-- truncated -->`;
    }
    return compacted;
}

function buildChatHistory(
    prompt,
    {
        formFactor,
        currentHtml,
        screenshot,
        isHomePage = false,
        userApps = [],
    } = {},
) {
    const isHomeWidget = formFactor === "widget";
    const boundedCurrentHtml = compactCurrentHtml(currentHtml, {
        isHomeWidget,
    });
    const isModify = Boolean(boundedCurrentHtml);
    const appletsSkill = isHomeWidget
        ? ""
        : `\n${APPLETS_HTML_GENERATION_GUIDE}`;
    const homeCraftSection = isHomePage
        ? `\nCUSTOM HOME PAGE CRAFT & WONDER:
- Concierge is an AI-powered creative dreamscape. Make this custom Home page genuinely breathtaking, tactile, alive, and effortless to use — something that sparks delight every time the user opens Concierge!
- Fully embrace the user's aesthetic ambition: for atmospheric worlds, starfields, cosmic portals, studios, gardens, or kinetic art, build rich layered Canvas/SVG visuals, luminous color harmony, smooth 60fps organic motion (respecting prefers-reduced-motion), subtle hover/pointer parallax or glow, crisp legibility, and responsive full-viewport framing on both desktop and mobile.
- For navigation hubs, portals, or clickable menus in Concierge, ALWAYS route clicks through \`ConciergeSDK.navigation.open(path)\` (with a safe fallback only when \`ConciergeSDK\` is absent).
- Built-in Concierge internal menu routes you may link to: ${JSON.stringify(CONCIERGE_HOME_MENU_ROUTES)}.${userApps.length ? `\n- The user's own Concierge apps you may also feature when fitting: ${JSON.stringify(userApps)}.` : ""}
- Keep the single HTML document crisp, clean, and compact (prefer procedural Canvas/SVG geometry and tight inline styles over huge repetitive tables or bloated inline assets) so it streams fast and runs effortlessly at 60fps.
- Keep the interface genuinely interactive and functional — never leave dead placeholder buttons or fabricated live analytics.`
        : `\nVISUAL CRAFT & WONDER:
- Concierge is an AI-powered creative dreamscape. Make this interactive app genuinely beautiful, tactile, cohesive, and delightful to use — intentional typography, luminous color harmony, crisp contrast, responsive layout on both desktop and mobile, smooth micro-interactions (respecting prefers-reduced-motion), and thoughtful empty/loading/error states.
- Keep the single HTML document crisp, clean, and compact (prefer procedural Canvas/SVG geometry and tight inline styles over bloated repetitive markup) so it streams fast and runs smoothly at 60fps.`;
    const systemPrompt = `You generate polished, beautiful, production-ready HTML applets for Concierge.

Return only a single complete HTML document with inline CSS/JS as needed.
${APPLET_API_SELECTION}
${HTML_CITATION_RULES}
${isHomeWidget ? `${HOME_WIDGET_FORM_FACTOR_RULES}${HOME_WIDGET_IMAGERY_RULES}` : homeCraftSection}
OUTPUT RULES:
- Return ONLY the HTML code. No markdown fences or explanations.
- Prefer semantic HTML, accessible controls, and clear visual hierarchy.
- Never put an agentContext ID in generated HTML or UI; the server supplies the saved binding.
- For answers from ConciergeSDK.agent.chat, always pass the complete response to ConciergeSDK.agent.render. Never copy context facts into HTML/JavaScript. Never build custom citation/source/reference chips.
- For media-generation applets, generated JavaScript must call ConciergeSDK.media.models plus ConciergeSDK.media.create/createImage/createVideo/createMusic/createSpeech and monitor with ConciergeSDK.tasks.wait or ConciergeSDK.tasks.get; do not invent completed media URLs or build a separate media pipeline.
- For transcription applets, generated JavaScript must call ConciergeSDK.media.transcribe and poll ConciergeSDK.tasks.get; include local file upload, media URL/YouTube input, media preview, progress/status, and final output; never invent/sample transcript text, use Web Speech, or add fallback transcript paths.
- Keep the code readable and maintainable.
${appletsSkill}`;

    let userText = prompt.trim();
    if (isModify) {
        userText = `Here is the current HTML of the applet:

${boundedCurrentHtml}

Apply these modification instructions and return a complete updated HTML document:
${prompt.trim()}${isHomeWidget ? `\n\n${HOME_WIDGET_USER_REMINDER}` : ""}`;
    } else if (isHomeWidget) {
        userText = `${prompt.trim()}

${HOME_WIDGET_USER_REMINDER}`;
    }

    const screenshotUrl = normalizeScreenshotDataUrl(screenshot);
    if (screenshotUrl) {
        userText = `${SCREENSHOT_HINT}\n\n${userText}`;
    }

    const userContent = [
        JSON.stringify({
            type: "text",
            text: userText,
        }),
    ];
    if (screenshotUrl) {
        userContent.push(
            JSON.stringify({
                type: "image_url",
                url: screenshotUrl,
                image_url: { url: screenshotUrl },
            }),
        );
    }

    return [
        {
            role: "system",
            content: [
                JSON.stringify({
                    type: "text",
                    text: systemPrompt,
                }),
            ],
        },
        {
            role: "user",
            content: userContent,
        },
    ];
}

export async function createAppletGenerationResponse(
    req,
    { timeoutMs, maxAttempts = Infinity, deferCitationReview = false } = {},
) {
    try {
        const {
            prompt,
            formFactor,
            currentHtml,
            screenshot,
            purpose,
            language,
            skipClarification,
        } = await req.json();

        if (typeof prompt !== "string" || !prompt.trim()) {
            return NextResponse.json(
                { error: "Prompt is required" },
                { status: 400 },
            );
        }

        const currentUser = await getCurrentUser();

        const preferredModel = DEFAULT_APPLET_GENERATION_MODEL;
        const modelFallbacks = [
            preferredModel,
            config.cortex.defaultChatModel,
        ].filter(
            (model, index, array) => model && array.indexOf(model) === index,
        );

        const normalizedFormFactor =
            formFactor === "widget" ? "widget" : undefined;
        const isHomePage = purpose === "home-page";
        let userApps = [];
        if (isHomePage && currentUser?._id) {
            try {
                const { applets } = await listAppletRegistry(currentUser);
                userApps = (applets || [])
                    .filter((a) => a.version === 2 && a.name && a.app?.slug)
                    .slice(0, 12)
                    .map((a) => ({
                        name: a.name,
                        path: `/apps/${a.app.slug}`,
                    }));
            } catch {
                // Optional enrichment for personalized Home launchers.
            }
        }

        const variables = {
            chatHistory: buildChatHistory(prompt, {
                formFactor: normalizedFormFactor,
                currentHtml,
                screenshot,
                isHomePage,
                userApps,
            }),
            reasoningEffort: APPLET_GENERATION_REASONING_EFFORT,
            stream: true,
        };

        const graphqlClient = getClient();
        const modelAttempts = getAppletGenerationAttempts(modelFallbacks).slice(
            0,
            maxAttempts,
        );

        return createGraphqlProgressSseResponse({
            logPrefix: "generate-applet",
            signal: req.signal,
            timeoutMs: timeoutMs ?? 180000,
            resetTimeoutOnActivity: timeoutMs == null,
            maxDurationMs: timeoutMs == null ? 600000 : undefined,
            keepAliveMs: 15000,
            run: async ({
                sendEvent,
                closeStream,
                unsubscribe,
                subscribeToRequestProgress,
            }) => {
                const runAttempt = async (model) => {
                    const { response } = await executeRunWorkspacePrompt({
                        graphqlClient,
                        variables,
                        models: [model],
                        includeStream: true,
                        onUnsupportedReasoningEffort: (error) => {
                            console.warn(
                                "[generate-applet] Cortex rejected reasoningEffort; retried without it.",
                                error?.message || error,
                            );
                        },
                    });

                    const subscriptionId =
                        response.data?.[RUN_WORKSPACE_PROMPT_PATHWAY]?.result;
                    if (!subscriptionId) {
                        throw new Error(
                            "Cortex did not start applet generation",
                        );
                    }

                    return new Promise((resolve) => {
                        let accumulated = "";

                        const finishFailure = (message) => {
                            unsubscribe();
                            resolve({ ok: false, error: message });
                        };

                        subscribeToRequestProgress(
                            graphqlClient,
                            subscriptionId,
                            {
                                next: (result) => {
                                    const {
                                        progress,
                                        data: resultData,
                                        error,
                                    } = result;

                                    if (error) {
                                        finishFailure(error);
                                        return;
                                    }

                                    const textContent =
                                        extractTextFromProgressData(resultData);

                                    if (textContent) {
                                        accumulated += textContent;
                                        sendEvent("data", {
                                            chunk: textContent,
                                        });
                                    }

                                    if (progress === 1) {
                                        const html =
                                            postProcessHtml(accumulated);
                                        if (html) {
                                            unsubscribe();
                                            resolve({ ok: true, html });
                                            return;
                                        }

                                        finishFailure(
                                            "Applet generation completed without HTML",
                                        );
                                    }
                                },
                                error: (subscriptionError) => {
                                    console.error(
                                        "[generate-applet] Subscription error:",
                                        subscriptionError,
                                    );
                                    finishFailure(
                                        subscriptionError?.message ||
                                            "Subscription failed",
                                    );
                                },
                                complete: () => {
                                    finishFailure(
                                        "Applet generation stream ended before HTML was produced",
                                    );
                                },
                            },
                        );
                    });
                };

                try {
                    let lastError = "Applet generation failed";
                    let homePlan;
                    const reviewHome = async (html) => {
                        sendEvent("status", {
                            stage: html ? "reviewing" : "planning",
                        });
                        try {
                            const review = await reviewHomePageFeasibility({
                                graphqlClient,
                                model: preferredModel,
                                prompt,
                                language: language === "ar" ? "ar" : "en",
                                plan: homePlan,
                                html,
                                userApps,
                            });
                            if (review.status === "ready") return review.plan;
                            sendEvent("error", {
                                code: "HOME_PAGE_NEEDS_INPUT",
                                error: review.reason,
                                alternatives: review.alternatives,
                            });
                        } catch {
                            sendEvent("error", {
                                code: "HOME_PAGE_REVIEW_FAILED",
                            });
                        }
                        closeStream();
                        return null;
                    };

                    if (isHomePage) {
                        if (skipClarification) {
                            homePlan = `Bring the user's creative Home page vision to life faithfully using rich browser craft and documented ConciergeSDK capabilities: ${prompt.trim()}`;
                        } else {
                            homePlan = await reviewHome();
                            if (!homePlan) return;
                        }
                        variables.chatHistory = buildChatHistory(
                            `${prompt}\n\nCreative build plan: ${homePlan}\nMake this Home page genuinely beautiful, tactile, responsive, and truly functional. Wire any Concierge menu or app actions through ConciergeSDK.navigation.open(path). Never emit placeholder stubs or fabricated external metrics.`,
                            {
                                formFactor: normalizedFormFactor,
                                currentHtml,
                                screenshot,
                                isHomePage,
                                userApps,
                            },
                        );
                        sendEvent("status", {
                            stage: "generating",
                            plan: homePlan,
                        });
                    } else {
                        sendEvent("status", {
                            stage: "generating",
                        });
                    }

                    for (const model of modelAttempts) {
                        let result;
                        try {
                            result = await runAttempt(model);
                        } catch (error) {
                            result = {
                                ok: false,
                                error:
                                    error?.message ||
                                    "Failed to start applet generation",
                            };
                        }

                        if (result.ok) {
                            const issues = [
                                ...reviewAppletApis(result.html),
                                ...(deferCitationReview
                                    ? []
                                    : reviewHtmlCitations(result.html)),
                            ];
                            if (issues.length) {
                                sendEvent("error", {
                                    code: issues[0].code,
                                    error: issues[0].message,
                                });
                                closeStream();
                                return;
                            }
                            if (isHomePage && !(await reviewHome(result.html)))
                                return;
                            sendEvent("complete", { html: result.html });
                            closeStream();
                            return;
                        }

                        lastError = result.error || lastError;
                    }

                    sendEvent("error", {
                        error:
                            modelAttempts.length > 1
                                ? `${lastError}. Retried once.`
                                : lastError,
                    });
                    closeStream();
                } catch (error) {
                    console.error(
                        "[generate-applet] Error setting up subscription:",
                        error,
                    );
                    sendEvent("error", {
                        error: error?.message || "Failed to stream applet",
                    });
                    unsubscribe();
                    closeStream();
                }
            },
        });
    } catch (error) {
        console.error("Error generating applet:", error);
        return NextResponse.json(
            { error: "Failed to generate applet" },
            { status: 500 },
        );
    }
}
