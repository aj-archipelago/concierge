import { getCurrentUser } from "../utils/auth.js";
import {
    fetchShortLivedUrl,
    extractBlobPathFromUrl,
    extractHashFromBlobUrl,
    fetchAllowedBlobUrl,
    sanitizeFilename,
    validateAllowedBlobUrl,
} from "../utils/llm-file-utils.js";
import archiver from "archiver";
import mime from "mime-types";
import { Readable } from "node:stream";
import { stageDownloads } from "../utils/staged-downloads.mjs";

/**
 * Determine file extension from content-type header or URL.
 * @param {string} contentType - Content-Type header value
 * @param {string} url - File URL
 * @returns {string} Extension with dot, e.g. ".pdf"
 */
function getExtensionFromResponse(contentType, url) {
    // Try content-type first
    if (contentType) {
        const mimeBase = contentType.split(";")[0].trim();
        const ext = mime.extension(mimeBase);
        if (ext) return `.${ext}`;
    }
    // Fallback: extract from URL path
    try {
        const pathname = new URL(url).pathname;
        const lastDot = pathname.lastIndexOf(".");
        if (lastDot > 0) {
            const ext = pathname.slice(lastDot).split("?")[0].toLowerCase();
            if (ext.length <= 5) return ext;
        }
    } catch {
        // ignore
    }
    return ".bin";
}

export async function POST(req) {
    const user = await getCurrentUser();

    // Validate authentication
    if (!user) {
        return Response.json(
            { error: "Authentication required" },
            { status: 401 },
        );
    }

    let cleanupStaged;
    try {
        const body = await req.json();
        // Support both old format (urls array) and new format (files array with url and filename)
        const { urls, files } = body;

        // Normalize to new format
        let fileData = [];
        if (files && Array.isArray(files)) {
            fileData = files;
        } else if (urls && Array.isArray(urls)) {
            // Legacy format: convert URLs array to file data format
            fileData = urls.map((url) => ({ url, filename: null }));
        } else {
            return Response.json(
                {
                    error: "Invalid request: must provide 'urls' or 'files' array",
                },
                { status: 400 },
            );
        }

        if (fileData.length === 0) {
            return Response.json(
                { error: "No files provided" },
                { status: 400 },
            );
        }

        // Validate all URLs are from allowed domains
        for (const fileInfo of fileData) {
            try {
                validateAllowedBlobUrl(fileInfo.url);
            } catch (error) {
                return Response.json(
                    { error: error.message || "Invalid URL in request" },
                    { status: error.status || 400 },
                );
            }
        }

        // Apply reasonable limits
        const MAX_FILES = 100;
        const MAX_TOTAL_SIZE_MB = 1000; // 1GB limit
        const MAX_TOTAL_SIZE_BYTES = MAX_TOTAL_SIZE_MB * 1024 * 1024;

        if (fileData.length > MAX_FILES) {
            return Response.json(
                {
                    error: "Too many files selected. Maximum 100 files allowed.",
                },
                { status: 400 },
            );
        }

        const staged = await stageDownloads(fileData, {
            maxBytes: MAX_TOTAL_SIZE_BYTES,
            signal: req.signal,
            fetchFile: async (fileInfo, index) => {
                const { url, filename: providedFilename } = fileInfo;
                let response = await fetchAllowedBlobUrl(url, {
                    signal: req.signal,
                });
                if (response.status === 403) {
                    const blobPath = extractBlobPathFromUrl(url);
                    const hash = extractHashFromBlobUrl(url);
                    const contextId = fileInfo.contextId || user.contextId;
                    if ((blobPath || hash) && contextId) {
                        await response.body?.cancel();
                        const refreshed = await fetchShortLivedUrl({
                            blobPath,
                            hash,
                            contextId,
                        });
                        if (refreshed?.url) {
                            response = await fetchAllowedBlobUrl(
                                refreshed.url,
                                { signal: req.signal },
                            );
                        }
                    }
                }
                const extension = getExtensionFromResponse(
                    response.headers.get("content-type"),
                    url,
                );
                const filename = providedFilename
                    ? providedFilename +
                      (providedFilename.includes(".") ? "" : extension)
                    : `media_${index + 1}${extension}`;
                return { response, filename: sanitizeFilename(filename) };
            },
        });
        cleanupStaged = staged.cleanup;
        if (staged.files.length === 0) {
            await staged.cleanup();
            return Response.json(
                { error: "No files were successfully fetched" },
                { status: 400 },
            );
        }

        const archive = archiver("zip", { zlib: { level: 1 } });
        let cleaned = false;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            req.signal?.removeEventListener("abort", abort);
            void staged.cleanup().catch((error) =>
                console.error("Media download cleanup failed", {
                    code: error.code,
                }),
            );
        };
        const abort = () => {
            archive.abort();
            archive.destroy();
            cleanup();
        };
        archive.once("end", cleanup);
        archive.once("close", cleanup);
        archive.once("error", cleanup);
        req.signal?.addEventListener("abort", abort, { once: true });
        try {
            for (const file of staged.files)
                archive.file(file.path, { name: file.filename });
            const bodyStream = Readable.toWeb(archive);
            void archive.finalize().catch((error) => archive.destroy(error));
            if (req.signal?.aborted) abort();
            return new Response(bodyStream, {
                headers: {
                    "Content-Type": "application/zip",
                    "Content-Disposition": `attachment; filename="media_download_${Date.now()}.zip"`,
                    "Cache-Control": "private, no-store",
                },
            });
        } catch (error) {
            abort();
            throw error;
        }
    } catch (error) {
        await cleanupStaged?.();
        if (error.code === "DOWNLOAD_BUSY") {
            return Response.json(
                { error: error.message },
                { status: 429, headers: { "Retry-After": "5" } },
            );
        }
        if (error.code === "DOWNLOAD_SIZE_LIMIT") {
            return Response.json(
                {
                    error: "Total file size too large. Maximum allowed is 1000MB.",
                },
                { status: 400 },
            );
        }
        console.error("Error in media proxy:", error);
        return Response.json(
            { error: "Failed to create ZIP file" },
            { status: 500 },
        );
    }
}

export const dynamic = "force-dynamic";
