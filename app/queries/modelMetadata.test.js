import {
    getProviderFromModelId,
    isSelectableMediaModel,
    resolveAgentModelForSend,
} from "./modelMetadata";

const agentModels = [
    {
        modelId: "cortex-agent-chat",
        displayName: "Fastest Large Model",
        provider: "cortex",
        isAgentic: true,
        isModelGroup: true,
        isDefault: true,
    },
    {
        modelId: "claude-46-opus-vertex",
        displayName: "Claude 4.6 Opus",
        provider: "anthropic",
        isAgentic: true,
    },
    {
        modelId: "claude-47-opus-vertex",
        displayName: "Claude 4.7 Opus",
        provider: "anthropic",
        isAgentic: true,
    },
    {
        modelId: "claude-5-sonnet-vertex",
        displayName: "Claude 5 Sonnet",
        provider: "anthropic",
        isAgentic: true,
    },
    {
        modelId: "oai-gpt54",
        displayName: "GPT 5.4",
        provider: "openai",
        isAgentic: true,
    },
    {
        modelId: "oai-gpt55",
        displayName: "GPT 5.5",
        provider: "openai",
        isAgentic: true,
    },
    {
        modelId: "xai-grok-4-3",
        displayName: "Grok 4.3",
        provider: "xai",
        isAgentic: true,
    },
    {
        modelId: "xai-grok-4-99",
        displayName: "Grok 4.99",
        provider: "xai",
        isAgentic: true,
    },
];

describe("resolveAgentModelForSend", () => {
    it("keeps an accepted agent model unchanged", () => {
        expect(
            resolveAgentModelForSend(
                "claude-47-opus-vertex",
                agentModels,
                {},
                "cortex-agent-chat",
            ),
        ).toBe("claude-47-opus-vertex");
    });

    it("uses metadata redirects when the target is accepted", () => {
        expect(
            resolveAgentModelForSend(
                "claude-3-opus-vertex",
                agentModels,
                { "claude-3-opus-vertex": "claude-46-opus-vertex" },
                "cortex-agent-chat",
            ),
        ).toBe("claude-46-opus-vertex");
    });

    it("uses metadata redirects for the Grok 4 alias", () => {
        expect(
            resolveAgentModelForSend(
                "xai-grok-4",
                agentModels,
                { "xai-grok-4": "xai-grok-4-3" },
                "cortex-agent-chat",
            ),
        ).toBe("xai-grok-4-3");
    });

    it("uses metadata redirects for older Claude Sonnet aliases", () => {
        expect(
            resolveAgentModelForSend(
                "claude-46-sonnet-vertex",
                agentModels,
                { "claude-46-sonnet-vertex": "claude-5-sonnet-vertex" },
                "cortex-agent-chat",
            ),
        ).toBe("claude-5-sonnet-vertex");
    });

    it("keeps a saved same-vendor model without an explicit redirect", () => {
        expect(
            resolveAgentModelForSend(
                "claude-41-opus-vertex",
                agentModels,
                {},
                "cortex-agent-chat",
            ),
        ).toBe("claude-41-opus-vertex");
    });

    it("keeps a saved OpenAI model without guessing a newer tier", () => {
        expect(
            resolveAgentModelForSend(
                "oai-gpt51",
                agentModels,
                {},
                "cortex-agent-chat",
            ),
        ).toBe("oai-gpt51");
    });

    it("preserves unknown IDs without inventing a migration", () => {
        expect(
            resolveAgentModelForSend(
                "unknown-legacy-model",
                agentModels,
                {},
                "cortex-agent-chat",
            ),
        ).toBe("unknown-legacy-model");
    });

    it("preserves the saved choice while metadata loads", () => {
        expect(
            resolveAgentModelForSend(
                "claude-41-opus-vertex",
                undefined,
                {},
                "cortex-agent-chat",
            ),
        ).toBe("claude-41-opus-vertex");
    });
});

describe("getProviderFromModelId", () => {
    it("infers xAI for Grok aliases before metadata has resolved them", () => {
        expect(getProviderFromModelId("xai-grok-4", agentModels)).toBe("xai");
    });
});

test("only the picker hides retired models; history metadata is unchanged", () => {
    const old = { modelId: "old", category: "video", isDeprecated: true };
    const current = { modelId: "current", category: "video" };
    const unavailable = {
        modelId: "gated",
        category: "image",
        isAvailable: false,
    };
    expect([old, current, unavailable].filter(isSelectableMediaModel)).toEqual([
        current,
    ]);
    expect(old.modelId).toBe("old");
});
