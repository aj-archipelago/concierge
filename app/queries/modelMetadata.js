import { isSelectableMediaModel } from "../../src/utils/mediaModelCatalog.js";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApolloClient } from "@apollo/client";
import { SYS_MODEL_METADATA } from "../../src/graphql";
import { resolveCatalogModelId } from "../../src/utils/modelCatalog";
export { isSelectableMediaModel } from "../../src/utils/mediaModelCatalog.js";

/**
 * Fetch all model metadata from cortex.
 * Returns { models: [...], redirects: {...} }
 */
export function useModelMetadata() {
    const client = useApolloClient();

    return useQuery({
        queryKey: ["modelMetadata"],
        queryFn: async () => {
            const { data } = await client.query({
                query: SYS_MODEL_METADATA,
                fetchPolicy: "network-only",
            });
            return JSON.parse(data.sys_model_metadata.result);
        },
        staleTime: 30 * 1000,
        refetchOnMount: "always",
    });
}

/**
 * Models with isAgentic: true — for the agent model picker.
 */
export function useAgentModels() {
    const { data, ...rest } = useModelMetadata();
    const agentModels = useMemo(
        () =>
            (data?.models?.filter((m) => m.isAgentic) || []).sort((a, b) => {
                if (Boolean(a.isModelGroup) !== Boolean(b.isModelGroup)) {
                    return a.isModelGroup ? -1 : 1;
                }

                const aName = a.displayName || a.modelId || "";
                const bName = b.displayName || b.modelId || "";
                const byName = aName.localeCompare(bName, undefined, {
                    sensitivity: "base",
                });

                if (byName !== 0) return byName;

                return (a.modelId || "").localeCompare(b.modelId || "");
            }),
        [data],
    );
    const redirects = data?.redirects || {};
    return { data: agentModels, redirects, ...rest };
}

/**
 * Chat models — for the workspace LLM selector.
 */
export function useChatModels() {
    const { data, ...rest } = useModelMetadata();
    const chatModels = useMemo(
        () => data?.models?.filter((m) => m.category === "chat") || [],
        [data],
    );
    const redirects = data?.redirects || {};
    return { data: chatModels, redirects, ...rest };
}

/**
 * Image, video, music, speech, and upscaling models — for the media page.
 */

export function useMediaModels() {
    const { data, ...rest } = useModelMetadata();
    const mediaModels = useMemo(
        () => data?.models?.filter(isSelectableMediaModel) || [],
        [data],
    );
    return { data: mediaModels, ...rest };
}

/**
 * Resolve a stored model ID to a valid one: follows configured redirects and otherwise preserves the original.
 * Only an absent selection falls back to the default.
 * Works for any model category (agent, chat, etc.).
 */
export function resolveModelId(modelId, models, redirects) {
    if (!models || models.length === 0) return modelId;

    if (modelId) return resolveCatalogModelId(modelId, redirects);
    return (
        models.find((m) => m.isDefault)?.modelId ||
        models[0]?.modelId ||
        modelId
    );
}

function normalizeText(value) {
    return String(value || "").toLowerCase();
}

function getModelSearchText(modelOrId) {
    if (!modelOrId) return "";
    if (typeof modelOrId === "string") return normalizeText(modelOrId);
    return normalizeText(
        [
            modelOrId.modelId,
            modelOrId.displayName,
            modelOrId.name,
            modelOrId.provider,
        ].join(" "),
    );
}

function inferProvider(modelOrId) {
    const text = getModelSearchText(modelOrId);
    const explicitProvider =
        typeof modelOrId === "object" ? normalizeText(modelOrId.provider) : "";

    if (explicitProvider && explicitProvider !== "cortex") {
        return explicitProvider;
    }
    if (text.includes("claude") || text.includes("anthropic")) {
        return "anthropic";
    }
    if (text.includes("gemini") || text.includes("google")) {
        return "google";
    }
    if (text.includes("grok") || text.includes("xai")) {
        return "xai";
    }
    if (text.includes("kimi") || text.includes("moonshot")) {
        return "moonshot";
    }
    if (text.includes("llama") || text.includes("meta")) {
        return "meta";
    }
    if (
        text.includes("gpt") ||
        text.includes("openai") ||
        /^o\d/.test(text) ||
        text.includes("oai-")
    ) {
        return "openai";
    }

    return explicitProvider || null;
}

/** Resolve existing redirects without migrating a supported or unknown saved ID. */
export function resolveAgentModelForSend(
    modelId,
    agentModels,
    redirects,
    fallbackModelId,
) {
    if (modelId) return resolveCatalogModelId(modelId, redirects);
    return (
        fallbackModelId ||
        agentModels?.find((model) => model.isDefault)?.modelId ||
        agentModels?.[0]?.modelId ||
        modelId
    );
}

/**
 * Look up display name for a model ID.
 */
export function getDisplayNameFromModelId(modelId, models) {
    const model = models?.find((m) => m.modelId === modelId);
    return model?.displayName || modelId;
}

/**
 * Look up provider for a model ID.
 */
export function getProviderFromModelId(modelId, models) {
    const model = models?.find((m) => m.modelId === modelId);
    return model?.provider || inferProvider(modelId) || "openai";
}
