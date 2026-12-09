// Only the newest read for a tab may update it. Tool completions and periodic
// refreshes can overlap, and abort alone does not prevent an obsolete response.
export function createLatestWorkspaceReader(fetchImpl = fetch) {
    const pending = new Map();
    return {
        async read(key, url, onRead) {
            pending.get(key)?.abort();
            const controller = new AbortController();
            pending.set(key, controller);
            try {
                const response = await fetchImpl(url, {
                    cache: "no-store",
                    signal: controller.signal,
                });
                if (!response.ok) return;
                const text = await response.text();
                if (
                    !controller.signal.aborted &&
                    pending.get(key) === controller
                ) {
                    onRead(text);
                }
            } catch {
                // A failed refresh preserves the current preview.
            } finally {
                if (pending.get(key) === controller) pending.delete(key);
            }
        },
        cancel() {
            pending.forEach((controller) => controller.abort());
            pending.clear();
        },
    };
}
