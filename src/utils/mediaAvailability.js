// Temporary UX mitigation. Clear this list and redeploy the web app to restore
// access. Keep model metadata and saved settings intact throughout the outage.
export const temporarilyUnavailableMediaProviders = [];

export function isMediaModelTemporarilyUnavailable(model) {
    const modelId = typeof model === "string" ? model : model?.modelId;
    const provider = String(model?.provider || "").toLowerCase();
    return temporarilyUnavailableMediaProviders.some(
        (unavailableProvider) =>
            provider === unavailableProvider ||
            String(modelId || "")
                .toLowerCase()
                .startsWith(`${unavailableProvider}-`),
    );
}

export function getMediaAvailabilityErrorMessage(media, t) {
    const model = media?.model || media?.metadata?.model;
    const error = media?.error || media?.result?.error;
    const details =
        typeof error === "string" ? error : error?.message || error?.error;
    const reason = `${details || ""} ${media?.statusText || ""}`;
    if (
        (media?.type === "media-generation" ||
            String(model || "").startsWith("replicate-")) &&
        /\bE003\b/i.test(`${error?.code || ""} ${reason}`) &&
        /\brate (?:limit(?:ed)?|exceeded)\b/i.test(reason)
    ) {
        return t("mediaAvailability.modelRateLimited");
    }
    if (
        isMediaModelTemporarilyUnavailable(model) &&
        /\b402\b|payment required|insufficient credit|billing|credit balance/i.test(
            reason,
        )
    ) {
        return t("mediaAvailability.modelUnavailable");
    }
    return null;
}
