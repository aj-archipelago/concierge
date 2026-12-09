import {
    LEGACY_REASONING_EFFORTS,
    getReasoningEffortLevels,
    isReasoningEffortName,
    resolveReasoningEffort,
} from "./modelReasoningEffort.js";

// Compatibility for older metadata servers. This is not an allowed-value list.
export const REASONING_EFFORT_LEVELS = LEGACY_REASONING_EFFORTS;

export function reasoningEffortLevelLabelKey(level) {
    return `reasoning_effort_level_${level}`;
}

export const getReasoningEffortLevelsForModel = getReasoningEffortLevels;

export function normalizeReasoningEffortForModel(
    model,
    reasoningEffort,
    fallback = model?.defaultReasoningEffort || "low",
) {
    const candidate = reasoningEffort || fallback;
    // Preserve saved values while the model catalog is still loading.
    if (!model && isReasoningEffortName(candidate)) return candidate;
    return (
        resolveReasoningEffort(model, candidate) ||
        resolveReasoningEffort(model, fallback) ||
        getReasoningEffortLevels(model)[0] ||
        null
    );
}
