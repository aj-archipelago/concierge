import File from "../models/file.js";
import MediaItem from "../models/media-item.mjs";
import { checkMediaFile } from "./media-service-utils.js";
import { resolveStorageTarget } from "../../../src/utils/storageTargets.js";
import { fetchPublicFileBytes } from "./publicMediaUrlValidation.js";
import { connectorError } from "./connector-store.mjs";

export const GOOGLE_UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
export function validateUploadSource(source) {
    if (!source || typeof source !== "object" || Array.isArray(source))
        throw connectorError("google_upload_source_required");
    const keys = Object.keys(source);
    if (
        keys.length !== 1 ||
        !["fileId", "mediaId", "blobPath", "url"].includes(keys[0])
    )
        throw connectorError("google_upload_source_required");
    const value = source[keys[0]];
    if (typeof value !== "string" || !value.trim() || value.length > 8192)
        throw connectorError("google_upload_source_required");
    if ((source.fileId || source.mediaId) && !/^[a-f0-9]{24}$/i.test(value))
        throw connectorError("google_upload_source_required");
    if (source.url) {
        let url;
        try {
            url = new URL(source.url);
        } catch {
            throw connectorError("google_upload_source_required");
        }
        if (url.protocol !== "https:" || url.username || url.password)
            throw connectorError("google_upload_source_required");
    }
}

export async function resolveGoogleUploadSource(source, user) {
    validateUploadSource(source);
    let stored;
    if (source.fileId || source.mediaId) {
        stored = source.fileId
            ? await File.findOne({ _id: source.fileId, owner: user._id }).lean()
            : await MediaItem.findOne({
                  _id: source.mediaId,
                  user: user._id,
                  status: "completed",
              }).lean();
        if (!stored)
            throw connectorError("google_upload_source_unavailable", 404);
    }
    let url = stored?.url || source.url;
    const blobPath = stored?.blobPath || source.blobPath;
    if (blobPath || stored?.hash) {
        const resolved = await checkMediaFile({
            blobPath,
            hash: stored?.hash,
            storageTarget: resolveStorageTarget({ contextId: user.contextId }),
        });
        url = resolved?.url;
    }
    if (!url) throw connectorError("google_upload_source_unavailable", 404);
    try {
        return await fetchPublicFileBytes(url, {
            maxBytes: GOOGLE_UPLOAD_MAX_BYTES,
        });
    } catch (error) {
        throw connectorError(
            error.message === "file_source_too_large"
                ? "google_file_too_large"
                : "google_upload_source_unavailable",
            error.message === "file_source_too_large" ? 413 : 400,
        );
    }
}
