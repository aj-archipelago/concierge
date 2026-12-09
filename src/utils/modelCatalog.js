// Picker prominence is presentation only. It must never redirect a saved model.
export function resolveCatalogModelId(id, redirects = {}) {
    const visited = new Set();
    let current = id;
    while (typeof redirects[current] === "string" && !visited.has(current)) {
        visited.add(current);
        current = redirects[current];
    }
    return visited.has(current) ? id : current;
}

export function pickerModels(models, selectedId, showAll, search = "") {
    const query = search.trim().toLocaleLowerCase();
    const hasCuration = models.some((m) => m.pickerFeatured !== undefined);
    return models
        .filter(
            (m) =>
                (showAll ||
                    query ||
                    !hasCuration ||
                    m.pickerFeatured ||
                    m.modelId === selectedId) &&
                (!query ||
                    `${m.displayName || m.modelId} ${m.provider || ""}`
                        .toLocaleLowerCase()
                        .includes(query)),
        )
        .sort((a, b) => {
            if (Boolean(a.isModelGroup) !== Boolean(b.isModelGroup))
                return a.isModelGroup ? -1 : 1;
            if (a.provider !== b.provider) {
                const order = [
                    "cortex",
                    "openai",
                    "anthropic",
                    "google",
                    "xai",
                    "moonshot",
                ];
                const rank = (p) =>
                    order.includes(p) ? order.indexOf(p) : order.length;
                return (
                    rank(a.provider) - rank(b.provider) ||
                    String(a.provider).localeCompare(String(b.provider))
                );
            }
            return (
                (a.pickerOrder ?? 1000) - (b.pickerOrder ?? 1000) ||
                (a.displayName || a.modelId).localeCompare(
                    b.displayName || b.modelId,
                )
            );
        });
}
