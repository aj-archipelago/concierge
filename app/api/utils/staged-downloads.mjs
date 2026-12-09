import { mkdtemp, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

// Keep temporary storage bounded across requests in each web process. A slot is
// held until the ZIP consumer finishes or disconnects, not just while fetching.
let activeBatches = 0;
const MAX_ACTIVE_BATCHES = 2;

// Stage one file at a time so the ZIP endpoint never retains entire media files
// in memory. Enforce the limit while reading, including chunked responses.
export async function stageDownloads(items, { fetchFile, maxBytes, signal }) {
    signal?.throwIfAborted();
    if (activeBatches >= MAX_ACTIVE_BATCHES) {
        throw Object.assign(
            new Error("Downloads are busy. Please try again shortly."),
            {
                code: "DOWNLOAD_BUSY",
                status: 429,
            },
        );
    }
    activeBatches++;
    let directory;
    let cleanupPromise;
    const cleanup = () => {
        cleanupPromise ??= (async () => {
            try {
                if (directory)
                    await rm(directory, { recursive: true, force: true });
            } finally {
                activeBatches--;
            }
        })();
        return cleanupPromise;
    };
    const files = [];
    let totalBytes = 0;
    const tooLarge = () =>
        Object.assign(
            new Error("Selected files exceed the download size limit"),
            {
                code: "DOWNLOAD_SIZE_LIMIT",
                status: 400,
            },
        );
    try {
        directory = await mkdtemp(join(tmpdir(), "concierge-media-download-"));
        for (const [index, item] of items.entries()) {
            signal?.throwIfAborted();
            const path = join(directory, String(index));
            let bytes = 0;
            try {
                const { response, filename } = await fetchFile(item, index);
                if (!response.ok || !response.body) {
                    await response.body?.cancel();
                    throw new Error(
                        `Download returned HTTP ${response.status}`,
                    );
                }
                const declared = Number(response.headers.get("content-length"));
                if (
                    Number.isFinite(declared) &&
                    declared > maxBytes - totalBytes
                ) {
                    await response.body.cancel();
                    throw tooLarge();
                }
                const meter = new Transform({
                    transform(chunk, encoding, callback) {
                        bytes += chunk.length;
                        callback(
                            totalBytes + bytes > maxBytes ? tooLarge() : null,
                            chunk,
                        );
                    },
                });
                await pipeline(
                    Readable.fromWeb(response.body),
                    meter,
                    createWriteStream(path, { flags: "wx", mode: 0o600 }),
                    { signal },
                );
                totalBytes += bytes;
                files.push({ path, filename, bytes });
            } catch (error) {
                await rm(path, { force: true });
                if (error.code === "DOWNLOAD_SIZE_LIMIT" || signal?.aborted)
                    throw error;
                // Preserve the existing partial-download behavior without logging signed URLs.
                console.warn("Media download skipped a file", {
                    index,
                    code: error.code || error.name,
                });
            }
        }
        return { files, totalBytes, cleanup };
    } catch (error) {
        await cleanup();
        throw error;
    }
}
