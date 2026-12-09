import { authorizedMediaFetch } from "./cfh-client.mjs";
import { NextResponse } from "next/server.js";
import xxhash from "xxhash-wasm";
import {
    buildMediaHelperFileParams,
    buildMediaHelperListParams,
    getStorageContextId,
    createSkillStorageTarget,
    createAutomationStorageTarget,
} from "../../../src/utils/storageTargets.js";

/**
 * Hash a buffer using xxhash64
 * @param {Buffer} buffer - The buffer to hash
 * @returns {Promise<string>} - The hash as a hex string
 */
export async function hashBuffer(buffer) {
    const hasher = await xxhash();
    const xxh64 = hasher.create64();
    xxh64.update(buffer);
    return xxh64.digest().toString(16);
}

function getMediaHelperUrl() {
    const mediaHelperUrl =
        process.env.CORTEX_MEDIA_API_URL ||
        (process.env.NODE_ENV === "test" ? "http://media-helper.test" : null);
    if (!mediaHelperUrl) {
        throw new Error("Media helper URL is not defined");
    }
    return mediaHelperUrl;
}

function appendRoutingParams(url, input = {}) {
    const params = buildMediaHelperFileParams(input);
    for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
    }
    return params;
}

export function buildFileIdentifierAttempts({
    blobPath,
    hash,
    fallbackToHash = false,
} = {}) {
    const attempts = [];

    if (blobPath) {
        attempts.push({ blobPath, identifier: blobPath });
    }
    // Only explicit legacy reads may renew a moved historical hash reference.
    if (hash && (!blobPath || fallbackToHash)) {
        attempts.push({ hash, identifier: hash });
    }

    return attempts;
}

/**
 * Check if a file exists in CFH.
 * Uses blobPath when supplied; hash-only references are legacy compatibility.
 * @param {Object} params
 * @param {string} [params.blobPath] - Blob path within the container (preferred)
 * @param {string} [params.hash] - File hash (fallback)
 * @param {boolean} [params.ensureBackup=true] - Request backup creation during lookup
 * @param {boolean} [params.throwOnError=false] - Preserve lookup failures for deletion callers
 * @param {boolean} [params.fallbackToHash=true] - Allow legacy read lookup after a path miss
 * @returns {Promise<Object|null>} Response data or null on miss/error
 */
export async function checkMediaFile({
    storageAuthorization = {},
    blobPath,
    hash,
    signal,
    throwOnError = false,
    fallbackToHash = true,
    ensureBackup = true,
    ...routing
} = {}) {
    if (!blobPath && !hash) {
        return null;
    }

    try {
        for (const attempt of buildFileIdentifierAttempts({
            blobPath,
            hash,
            fallbackToHash,
        })) {
            const url = new URL(getMediaHelperUrl());
            if (attempt.blobPath) {
                url.searchParams.set("blobPath", attempt.blobPath);
            } else if (attempt.hash) {
                url.searchParams.set("hash", attempt.hash);
                url.searchParams.set("checkHash", "true");
            }
            if (!ensureBackup) url.searchParams.set("ensureBackup", "false");
            appendRoutingParams(url, routing);

            const response = await authorizedMediaFetch(
                url.toString(),
                {
                    cache: "no-store",
                    signal,
                },
                storageAuthorization,
            );
            if (!response.ok) {
                if (throwOnError && response.status !== 404) {
                    throw Object.assign(new Error("Media file lookup failed"), {
                        status: response.status,
                    });
                }
                continue;
            }

            const data = await response.json().catch(() => null);
            if (data?.url) {
                return data;
            }
            if (throwOnError)
                throw new Error("Invalid media file lookup response");
        }

        return null;
    } catch (error) {
        if (throwOnError) throw error;
        console.error("Error checking file in media service:", error);
        return null;
    }
}

/**
 * Delete a file from CFH.
 * Uses blobPath when supplied; hash-only references are legacy compatibility.
 * @param {Object} params
 * @param {string} [params.blobPath] - Blob path within the container (preferred)
 * @param {string} [params.hash] - File hash (fallback)
 * @returns {Promise<Object|null>} Response data or null on error
 */
export async function deleteMediaFile({
    blobPath,
    hash,
    storageAuthorization = {},
    ...routing
} = {}) {
    if (!blobPath && !hash) {
        return null;
    }

    try {
        let lastError = null;

        for (const attempt of buildFileIdentifierAttempts({
            blobPath,
            hash,
            fallbackToHash: false,
        })) {
            const url = new URL(getMediaHelperUrl());
            if (attempt.blobPath) {
                url.searchParams.set("blobPath", attempt.blobPath);
            } else if (attempt.hash) {
                url.searchParams.set("hash", attempt.hash);
            }
            appendRoutingParams(url, routing);

            const response = await authorizedMediaFetch(
                url.toString(),
                {
                    method: "DELETE",
                    headers: {
                        "Content-Type": "application/json",
                    },
                },
                storageAuthorization,
            );

            if (response.ok) {
                return response.json().catch(() => null);
            }

            const errorBody = await response.text().catch(() => "");
            lastError = new Error(
                `Delete failed for ${attempt.identifier}: ${response.statusText}. Response: ${errorBody}`,
            );
        }

        if (lastError) {
            throw lastError;
        }

        return null;
    } catch (error) {
        console.error("Error deleting file from media service:", error);
        return null;
    }
}

/**
 * Upload buffer to media service
 * @param {Buffer} fileBuffer - The file buffer
 * @param {Object} metadata - File metadata
 * @param {Object} options - Upload options
 * @param {string|null} options.userId - User ID for per-user container scoping
 * @param {string|null} options.workspaceId - Workspace ID for workspace-artifact or applet scoping
 * @param {string|null} options.chatId - Chat ID for chat-scoped files
 * @param {string|null} options.fileScope - File scope: 'global', 'chat', 'applet', 'applets', 'profile', 'articles', 'workspace-artifact'
 * @returns {Object} Upload result with data or error
 */
export async function uploadBufferToMediaService(
    fileBuffer,
    metadata,
    {
        storageTarget = null,
        subPath = null,
        storageAuthorization = {},
        ...routing
    } = {},
) {
    try {
        const mediaHelperUrl = getMediaHelperUrl();
        const routingParams = buildMediaHelperFileParams({
            storageTarget,
            ...routing,
        });
        const contextId =
            storageTarget || routingParams.fileScope
                ? getStorageContextId({ storageTarget, ...routing })
                : routing.contextId;

        // Create a Blob from the buffer to send as FormData
        const blob = new Blob([fileBuffer], { type: metadata.mimeType });
        const uploadFormData = new FormData();

        // Routing fields MUST be appended before the file so that
        // busboy has parsed them by the time the "file" event fires.
        // Otherwise processFile reads userId/fileScope/subPath as null
        // and the file lands in the wrong container/path.
        for (const [key, value] of Object.entries(routingParams)) {
            if (key === "contextId") continue;
            uploadFormData.append(key, value);
        }
        if (contextId) {
            uploadFormData.append("contextId", contextId);
        }
        if (subPath) {
            uploadFormData.append("subPath", subPath);
        }

        // File must come after routing fields (see above)
        uploadFormData.append("file", blob, metadata.filename);

        // Checksums used by document versioning stay with those records. They
        // are not cloud identifiers and do not create a CFH hash-map entry.

        const uploadResponse = await authorizedMediaFetch(
            mediaHelperUrl,
            {
                method: "POST",
                body: uploadFormData,
            },
            storageAuthorization,
        );

        if (!uploadResponse.ok) {
            const errorBody = await uploadResponse.text();
            throw new Error(
                `Upload failed: ${uploadResponse.statusText}. Response body: ${errorBody}`,
            );
        }

        const uploadData = await uploadResponse.json();

        // Validate upload response
        if (!uploadData.url) {
            throw new Error("Media file upload failed: Missing URL");
        }

        return { success: true, data: uploadData };
    } catch (error) {
        console.error("Error uploading to media service:", error);
        return {
            error: NextResponse.json(
                {
                    error:
                        "Failed to upload to media service: " + error.message,
                },
                { status: 500 },
            ),
        };
    }
}

async function listScopedFiles({
    userContextId,
    subPath,
    createStorageTarget,
    label,
}) {
    try {
        const url = new URL(getMediaHelperUrl());
        url.searchParams.set("listFolder", "true");
        const storageTarget = createStorageTarget(userContextId);
        const listParams = buildMediaHelperListParams({ storageTarget });
        for (const [key, value] of Object.entries(listParams)) {
            url.searchParams.set(key, value);
        }
        if (subPath) {
            url.searchParams.set("subPath", subPath);
        }

        const response = await authorizedMediaFetch(url.toString());
        if (!response.ok) {
            return [];
        }
        const data = await response.json();
        return data.files || [];
    } catch (error) {
        console.error(`Error listing ${label} files:`, error);
        return [];
    }
}

export async function listMediaFiles({
    storageTarget = null,
    subPath = null,
    throwOnError = false,
    ...routing
} = {}) {
    try {
        const url = new URL(getMediaHelperUrl());
        url.searchParams.set("listFolder", "true");
        const listParams = buildMediaHelperListParams({
            storageTarget,
            ...routing,
        });
        for (const [key, value] of Object.entries(listParams)) {
            url.searchParams.set(key, value);
        }
        if (subPath) {
            url.searchParams.set("subPath", subPath);
        }

        const response = await authorizedMediaFetch(url.toString());
        if (!response.ok) {
            if (throwOnError) throw new Error("Unable to list materials");
            return [];
        }
        const data = await response.json().catch(() => null);
        if (throwOnError && !Array.isArray(data?.files))
            throw new Error("Invalid material listing response");
        return Array.isArray(data?.files) ? data.files : [];
    } catch (error) {
        if (throwOnError) throw error;
        console.error("Error listing media files:", error);
        return [];
    }
}

/**
 * List files in a skill's directory in blob storage.
 * @param {string} userContextId - The user's context ID
 * @param {string} skillName - The skill name (used as subPath under skills/)
 * @returns {Promise<Array>} Array of file objects { name, filename, url, size, contentType }
 */
export async function listSkillFiles(userContextId, skillName) {
    return listScopedFiles({
        userContextId,
        subPath: skillName,
        createStorageTarget: createSkillStorageTarget,
        label: "skill",
    });
}

/**
 * List files in an automation's directory in blob storage.
 * @param {string} userContextId - The user's context ID
 * @param {string} automationSlug - The automation slug
 * @returns {Promise<Array>} Array of file objects
 */
export async function listAutomationFiles(
    userContextId,
    automationSlug,
    { throwOnError = false } = {},
) {
    return listMediaFiles({
        storageTarget: createAutomationStorageTarget(userContextId),
        subPath: automationSlug,
        throwOnError,
    });
}

/**
 * Read the text content of a blob by its path.
 * @param {string} blobPath - The blob path within the container
 * @param {Object} storageTarget - Storage target for routing
 * @returns {Promise<string|null>} The file's text content or null
 */
export async function readBlobContent(
    blobPath,
    storageTarget,
    storageAuthorization = {},
) {
    try {
        const fileInfo = await checkMediaFile({
            blobPath,
            storageTarget,
            storageAuthorization,
        });
        if (!fileInfo?.url) {
            return null;
        }
        const response = await fetch(fileInfo.url, {
            cache: "no-store",
        });
        if (!response.ok) {
            return null;
        }
        return await response.text();
    } catch (error) {
        console.error("Error reading blob content:", error);
        return null;
    }
}
