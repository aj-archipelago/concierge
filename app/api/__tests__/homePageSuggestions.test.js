/** @jest-environment node */
import { GET } from "../home-page-suggestions/route.js";
import { getCurrentUser } from "../utils/auth";
import { executeRunWorkspacePrompt } from "../utils/run-workspace-prompt.js";
import {
    APPLET_IDEA_RECIPES,
    HOME_PAGE_RECIPES,
} from "../../../src/content/homePageRecipes.js";

jest.mock("../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../utils/cortex-client.js", () => ({ getClient: () => ({}) }));
jest.mock("../utils/llm-file-utils.js", () => ({
    buildWorkspacePromptVariables: async (v) => v,
}));
jest.mock("../utils/run-workspace-prompt.js", () => ({
    executeRunWorkspacePrompt: jest.fn(),
}));
jest.mock("../canvas-applets/registry", () => ({
    listAppletRegistry: async () => ({
        applets: [{ version: 2, name: "Live audience metrics" }],
    }),
}));

beforeEach(() => {
    jest.resetAllMocks();
    getCurrentUser.mockResolvedValue({ _id: "user" });
});

test("requires authentication", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(executeRunWorkspacePrompt).not.toHaveBeenCalled();
});

test.each([
    '["csv","csv","invented","research"]',
    '["Real-time newsroom analytics dashboard with live metrics"]',
    "not json",
    "{}",
])(
    "filters unsafe live-feed ideas and fills four distinct suggestions (%s)",
    async (raw) => {
        executeRunWorkspacePrompt.mockResolvedValue({
            response: { data: { run_workspace_prompt: { result: raw } } },
        });
        const { suggestions } = await (await GET()).json();
        expect(suggestions).toHaveLength(4);
        expect(new Set(suggestions).size).toBe(4);
        for (const s of suggestions)
            expect(HOME_PAGE_RECIPES.map((r) => r.prompt)).toContain(s);
    },
);

test("preserves custom personalized creative suggestions from the model", async () => {
    const customIdeas = [
        "An interactive cosmic observatory where glowing planets launch Chat, Media, and my apps",
        "A serene morning desk with ambient light, quick notes, and an on-demand agent briefing",
    ];
    executeRunWorkspacePrompt.mockResolvedValue({
        response: {
            data: {
                run_workspace_prompt: { result: JSON.stringify(customIdeas) },
            },
        },
    });
    const { suggestions } = await (await GET()).json();
    expect(suggestions).toHaveLength(4);
    expect(suggestions[0]).toBe(customIdeas[0]);
    expect(suggestions[1]).toBe(customIdeas[1]);
});

test("preserves personalization order for approved recipes", async () => {
    executeRunWorkspacePrompt.mockResolvedValue({
        response: {
            data: { run_workspace_prompt: { result: '["csv","research"]' } },
        },
    });
    const { suggestions } = await (await GET()).json();
    expect(suggestions[0]).toBe(
        HOME_PAGE_RECIPES.find((r) => r.id === "csv").prompt,
    );
});

test("offers supported defaults when personalization is unavailable", async () => {
    executeRunWorkspacePrompt.mockRejectedValue(new Error("unavailable"));
    expect((await (await GET()).json()).suggestions).toHaveLength(4);
});

test("supports scope=applet with creative applet recipe fallbacks", async () => {
    executeRunWorkspacePrompt.mockRejectedValue(new Error("unavailable"));
    const res = await GET({
        url: "http://localhost/api/home-page-suggestions?scope=applet&language=en",
    });
    const { suggestions } = await res.json();
    expect(suggestions).toHaveLength(4);
    for (const s of suggestions) {
        expect(APPLET_IDEA_RECIPES.map((r) => r.prompt)).toContain(s);
    }
});
