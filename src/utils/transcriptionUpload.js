import { v4 as uuidv4 } from "uuid";
import { uploadFileToMediaHelper } from "./fileUploadUtils";
import { createUserGlobalStorageTarget } from "./storageTargets";

const RECOVERY_WINDOW_MS = 120_000;
const POLL_INTERVAL_MS = 3_000;

function abortableDelay(signal) {
    return new Promise((resolve, reject) => {
        const abort = () => {
            clearTimeout(timer);
            reject(signal.reason || new Error("Upload aborted"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", abort);
            resolve();
        }, POLL_INTERVAL_MS);
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
    });
}

async function recoverUpload(file, { contextId, serverUrl, subPath, signal }) {
    const deadline = Date.now() + RECOVERY_WINDOW_MS;
    const prefix = `global/${subPath}/`;
    while (Date.now() < deadline && !signal?.aborted) {
        const requestSignal = signal
            ? AbortSignal.any([signal, AbortSignal.timeout(10_000)])
            : AbortSignal.timeout(10_000);
        const url = new URL(serverUrl, window.location.origin);
        for (const [key, value] of Object.entries({
            userId: contextId,
            contextId,
            fileScope: "global",
            listNames: "true",
            subPath,
            fresh: "true",
            maxResults: "2",
        }))
            url.searchParams.set(key, value);
        try {
            const response = await fetch(url, { signal: requestSignal });
            if ([401, 403].includes(response.status)) return null;
            const listing = response.ok ? await response.json() : null;
            if (listing?.items?.length === 1 && !listing.truncated) {
                const [blobPath, size] = listing.items[0];
                // This random folder belongs to this attempt only. A completed
                // block blob has an exact byte count; partial staged blocks do not.
                if (
                    typeof blobPath === "string" &&
                    blobPath.startsWith(prefix) &&
                    !blobPath.slice(prefix.length).includes("/") &&
                    size === file.size
                ) {
                    for (const key of [
                        "listNames",
                        "subPath",
                        "fresh",
                        "maxResults",
                    ])
                        url.searchParams.delete(key);
                    url.searchParams.set("blobPath", blobPath);
                    url.searchParams.set("ensureBackup", "false");
                    url.searchParams.set("includeMetadata", "false");
                    const resolved = await fetch(url, {
                        signal: requestSignal,
                    });
                    if ([401, 403].includes(resolved.status)) return null;
                    const data = resolved.ok ? await resolved.json() : null;
                    if (
                        data?.url &&
                        data.blobPath === blobPath &&
                        data.size === file.size
                    )
                        return { ...data, displayFilename: file.name };
                }
            }
        } catch (error) {
            if (signal?.aborted) throw error;
            // A brief network outage may affect the confirmation request too.
        }
        if (Date.now() < deadline) await abortableDelay(signal);
    }
    return null;
}

export async function uploadTranscriptionFile(
    file,
    { contextId, serverUrl = "/media-helper", onProgress, onRecovery, signal },
) {
    if (signal?.aborted) throw signal.reason || new Error("Upload aborted");
    const subPath = `transcriptions/${uuidv4()}`;
    try {
        return await uploadFileToMediaHelper(file, {
            storageTarget: createUserGlobalStorageTarget(contextId),
            subPath,
            serverUrl,
            onProgress,
            signal,
        });
    } catch (error) {
        if (
            signal?.aborted ||
            error.message === "Upload aborted" ||
            (error.status >= 400 && error.status < 500 && error.status !== 408)
        )
            throw error;
        onRecovery?.();
        const recovered = await recoverUpload(file, {
            contextId,
            serverUrl,
            subPath,
            signal,
        });
        if (recovered) return recovered;
        throw error;
    }
}
