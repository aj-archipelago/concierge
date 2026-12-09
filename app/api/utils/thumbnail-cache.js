import crypto from "crypto";
import sharp from "sharp";

// Keep libvips memory bounded and predictable inside Next.js containers:
// disable libvips's internal operation cache (we own our bounded 32MB LRU)
// and cap internal threads per resize so Node's threadpool stays responsive.
try {
    sharp.cache(false);
    sharp.concurrency(2);
} catch {
    // Ignore in mocked test environments
}

// Allowed width buckets prevent cache fragmentation / unbounded resize abuse.
export const ALLOWED_THUMBNAIL_WIDTHS = Object.freeze([
    160, 320, 480, 640, 960,
]);
const DEFAULT_QUALITY = 78;
const MIN_QUALITY = 40;
const MAX_QUALITY = 90;

// Bounded in-memory LRU cache (~32 MB / 600 thumbnails) shared across requests
// in the Node process so the server only downloads & resizes each thumbnail once.
const MAX_CACHE_ENTRIES = 600;
const MAX_CACHE_BYTES = 32 * 1024 * 1024;
export const MAX_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024;

// Hard concurrency ceiling with immediate load shedding (no unbounded queue).
export const MAX_CONCURRENT_RESIZES = 3;
let activeResizeCount = 0;
const inFlightResizes = new Map();

// Formats sharp can safely resize to WebP without losing animation/vector fidelity.
const RESIZABLE_CONTENT_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/avif",
    "image/tiff",
]);

class ThumbnailLruCache {
    constructor({
        maxEntries = MAX_CACHE_ENTRIES,
        maxBytes = MAX_CACHE_BYTES,
    } = {}) {
        this.maxEntries = maxEntries;
        this.maxBytes = maxBytes;
        this.map = new Map();
        this.totalBytes = 0;
    }

    get(key) {
        const entry = this.map.get(key);
        if (!entry) return null;
        // Refresh recency
        this.map.delete(key);
        this.map.set(key, entry);
        return entry;
    }

    set(key, entry) {
        const size = entry?.buffer?.length || 0;
        if (size <= 0 || size > this.maxBytes) return;

        if (this.map.has(key)) {
            this.totalBytes -= this.map.get(key).buffer.length;
            this.map.delete(key);
        }

        while (
            this.map.size >= this.maxEntries ||
            this.totalBytes + size > this.maxBytes
        ) {
            const oldestKey = this.map.keys().next().value;
            if (oldestKey === undefined) break;
            const oldest = this.map.get(oldestKey);
            this.totalBytes -= oldest?.buffer?.length || 0;
            this.map.delete(oldestKey);
        }

        this.map.set(key, entry);
        this.totalBytes += size;
    }

    clear() {
        this.map.clear();
        this.totalBytes = 0;
    }

    get size() {
        return this.map.size;
    }
}

export const serverThumbnailCache = new ThumbnailLruCache();

/**
 * Snaps a requested width to the nearest allowed bucket (rounding up so images
 * stay crisp), or returns null if no resize was requested.
 */
export function parseThumbnailParams(searchParams) {
    const rawW = searchParams.get("w");
    if (!rawW) return null;
    const parsedW = parseInt(rawW, 10);
    if (!Number.isFinite(parsedW) || parsedW <= 0) return null;

    const width =
        ALLOWED_THUMBNAIL_WIDTHS.find((bucket) => bucket >= parsedW) ||
        ALLOWED_THUMBNAIL_WIDTHS[ALLOWED_THUMBNAIL_WIDTHS.length - 1];

    const rawQ = parseInt(searchParams.get("q") || "", 10);
    const quality = Number.isFinite(rawQ)
        ? Math.min(MAX_QUALITY, Math.max(MIN_QUALITY, rawQ))
        : DEFAULT_QUALITY;

    const fmt = (searchParams.get("fmt") || "webp").toLowerCase();
    return {
        width,
        quality,
        format: fmt === "webp" ? "webp" : "webp",
    };
}

/**
 * Strips rotating SAS query parameters so the cache key reflects the immutable
 * blob identity (`origin + pathname`).
 */
export function getStableBlobCacheKey(
    url,
    { width, quality, format = "webp" },
) {
    if (!url) return null;
    try {
        const parsed = new URL(url);
        return `${parsed.origin}${parsed.pathname}|w=${width}|q=${quality}|fmt=${format}`;
    } catch {
        return null;
    }
}

export function isResizableImageContentType(contentType = "") {
    const normalized = String(contentType || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
    return RESIZABLE_CONTENT_TYPES.has(normalized);
}

/**
 * Resizes an image buffer to a compact WebP thumbnail and computes a weak ETag.
 */
export async function buildWebpThumbnail(
    sourceBuffer,
    { width, quality = DEFAULT_QUALITY },
) {
    if (!sourceBuffer || sourceBuffer.length === 0) {
        return null;
    }
    if (sourceBuffer.length > MAX_SOURCE_IMAGE_BYTES) {
        return null;
    }

    const buffer = await sharp(sourceBuffer, { failOn: "none" })
        .rotate()
        .resize({
            width,
            withoutEnlargement: true,
        })
        .webp({ quality, effort: 4 })
        .toBuffer();

    const etag = `W/"${crypto
        .createHash("sha1")
        .update(buffer)
        .digest("hex")
        .slice(0, 16)}"`;

    return {
        buffer,
        contentType: "image/webp",
        etag,
    };
}

export function getInFlightResize(cacheKey) {
    return cacheKey ? inFlightResizes.get(cacheKey) || null : null;
}

export function canAcceptResize() {
    return activeResizeCount < MAX_CONCURRENT_RESIZES;
}

export function getActiveResizeCount() {
    return activeResizeCount;
}

/**
 * Runs a thumbnail resize under the hard concurrency cap with in-flight
 * coalescing. Returns `{ shed: true }` immediately if the server is already
 * at capacity so the caller can stream the original blob with zero buffering.
 */
export async function runCoalescedThumbnailResize(cacheKey, taskFn) {
    if (cacheKey && inFlightResizes.has(cacheKey)) {
        const result = await inFlightResizes.get(cacheKey);
        return { shed: false, thumb: result, coalesced: true };
    }

    if (activeResizeCount >= MAX_CONCURRENT_RESIZES) {
        return { shed: true, thumb: null, coalesced: false };
    }

    activeResizeCount += 1;
    const promise = (async () => {
        try {
            const thumb = await taskFn();
            if (thumb && cacheKey) {
                serverThumbnailCache.set(cacheKey, thumb);
            }
            return thumb;
        } finally {
            activeResizeCount = Math.max(0, activeResizeCount - 1);
            if (cacheKey) {
                inFlightResizes.delete(cacheKey);
            }
        }
    })();

    if (cacheKey) {
        inFlightResizes.set(cacheKey, promise);
    }

    const thumb = await promise;
    return { shed: false, thumb, coalesced: false };
}
