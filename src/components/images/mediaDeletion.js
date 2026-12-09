import { buildMediaHelperFileParams } from "../../utils/storageTargets";

// Keep confirmed successes removed even when another item fails. The file
// manager uses these results to restore only the unsuccessful selections.
export async function deleteMediaSelection(
    files,
    { deleteMediaItem, storageTarget, origin, fetchImpl = fetch },
) {
    const routingParams = buildMediaHelperFileParams({ storageTarget });
    const results = { deletedFiles: [], failedFiles: [] };

    for (const file of files) {
        try {
            const media = file?._mediaItem || file;
            const taskId = media?.taskId || file?.taskId;
            if (taskId) {
                await deleteMediaItem(taskId);
            } else {
                const blobPath = file?.blobPath || media?.blobPath;
                const hash = file?.hash || media?.hash;
                if (!blobPath && !hash) {
                    throw new Error("Missing file identifier");
                }
                const url = new URL("/api/files/delete", origin);
                if (blobPath) url.searchParams.set("blobPath", blobPath);
                if (hash) url.searchParams.set("hash", hash);
                for (const [key, value] of Object.entries(routingParams)) {
                    url.searchParams.set(key, value);
                }
                const response = await fetchImpl(url.toString(), {
                    method: "DELETE",
                });
                if (!response.ok) {
                    throw new Error(
                        `File deletion failed (${response.status})`,
                    );
                }
            }
            results.deletedFiles.push(file);
        } catch {
            results.failedFiles.push(file);
        }
    }

    if (results.failedFiles.length) {
        throw Object.assign(new Error("Some media could not be deleted"), {
            results,
        });
    }
    return results;
}
