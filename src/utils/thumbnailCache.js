import { useEffect, useState } from "react";
import { getDownloadUrl } from "./fileDownloadUtils";

const ALLOWED_WIDTHS = [160, 320, 480, 640, 960];
const DEFAULT_WIDTH = 480;
const DEFAULT_QUALITY = 78;
const CACHE_STORAGE_NAME = "concierge-thumbnails-v1";
const MAX_CACHE_STORAGE_ENTRIES = 300;
const MAX_MEMORY_ENTRIES = 240;

// In-memory decoded blob URL cache: survives route transitions with 0ms paint.
const memoryObjectUrls = new Map();
// In-flight deduplication so startup prefetch + page mount never double-fetch.
const inFlightRequests = new Map();
// Track which themes have already been prefetched this session.
const prefetchedThemes = new Set();

export function snapThumbnailWidth(width = DEFAULT_WIDTH) {
    const parsed = Number(width);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_WIDTH;
    return (
        ALLOWED_WIDTHS.find((bucket) => bucket >= parsed) ||
        ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1]
    );
}

/**
 * Builds a resized WebP thumbnail URL routed through /api/image-proxy for blob
 * storage URLs. Non-blob URLs (e.g. /public assets or data: URLs) pass through.
 */
export function getThumbnailUrl(
    url,
    { width = DEFAULT_WIDTH, quality = DEFAULT_QUALITY } = {},
) {
    if (!url || typeof url !== "string") return url;
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;

    const proxied = getDownloadUrl(url);
    if (!proxied || !proxied.startsWith("/api/image-proxy")) {
        return proxied;
    }

    try {
        const parsed = new URL(proxied, "http://localhost");
        parsed.searchParams.set("w", String(snapThumbnailWidth(width)));
        parsed.searchParams.set("q", String(quality));
        parsed.searchParams.set("fmt", "webp");
        return `${parsed.pathname}${parsed.search}`;
    } catch {
        return proxied;
    }
}

/**
 * Derives a SAS-free, content-stable cache key for a thumbnail URL so browser
 * Cache Storage & memory cache stay warm even after Azure SAS tokens rotate.
 */
export function getStableThumbnailCacheKey(
    url,
    { width = DEFAULT_WIDTH, quality = DEFAULT_QUALITY } = {},
) {
    if (!url || typeof url !== "string") return null;
    if (url.startsWith("data:") || url.startsWith("blob:")) return null;

    let rawTarget = url;
    try {
        const base =
            typeof window !== "undefined"
                ? window.location.origin
                : "http://localhost";
        const parsed = new URL(url, base);
        if (parsed.pathname === "/api/image-proxy") {
            const inner = parsed.searchParams.get("url");
            if (inner) rawTarget = inner;
        }
        const targetUrl = new URL(rawTarget, base);
        const bucketW = snapThumbnailWidth(width);
        return `https://concierge-thumb.cache${targetUrl.pathname}?origin=${encodeURIComponent(
            targetUrl.origin,
        )}&w=${bucketW}&q=${quality}&fmt=webp`;
    } catch {
        return null;
    }
}

function canUseClientBlobCache() {
    return (
        typeof window !== "undefined" &&
        typeof fetch === "function" &&
        typeof URL?.createObjectURL === "function"
    );
}

function setMemoryObjectUrl(cacheKey, objectUrl) {
    if (memoryObjectUrls.has(cacheKey)) {
        const existing = memoryObjectUrls.get(cacheKey);
        if (existing === objectUrl) return;
        memoryObjectUrls.delete(cacheKey);
    }
    while (memoryObjectUrls.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = memoryObjectUrls.keys().next().value;
        if (!oldestKey) break;
        const oldestUrl = memoryObjectUrls.get(oldestKey);
        memoryObjectUrls.delete(oldestKey);
        try {
            URL.revokeObjectURL(oldestUrl);
        } catch {
            // Ignore revoke failures
        }
    }
    memoryObjectUrls.set(cacheKey, objectUrl);
}

async function openThumbnailCacheStorage() {
    if (typeof window === "undefined" || !("caches" in window)) return null;
    try {
        return await window.caches.open(CACHE_STORAGE_NAME);
    } catch {
        return null;
    }
}

async function pruneCacheStorage(cache) {
    try {
        const keys = await cache.keys();
        if (keys.length <= MAX_CACHE_STORAGE_ENTRIES) return;
        const excess = keys.length - MAX_CACHE_STORAGE_ENTRIES;
        for (let i = 0; i < excess; i += 1) {
            await cache.delete(keys[i]);
        }
    } catch {
        // Ignore pruning errors
    }
}

export function getMemoryCachedThumbnail(url, opts) {
    const key = getStableThumbnailCacheKey(url, opts);
    if (!key) return null;
    return memoryObjectUrls.get(key) || null;
}

/**
 * Resolves a thumbnail through:
 * 1) In-memory decoded blob URL (0ms)
 * 2) Browser Cache Storage keyed by SAS-free blob identity (0ms network)
 * 3) Resized WebP fetch from /api/image-proxy?w=...&fmt=webp
 */
export async function resolveCachedThumbnail(
    url,
    { width = DEFAULT_WIDTH, quality = DEFAULT_QUALITY } = {},
) {
    const fallbackUrl = getThumbnailUrl(url, { width, quality });
    if (!url || !canUseClientBlobCache()) return fallbackUrl;

    // Only cache same-origin /api/image-proxy thumbnails in Cache Storage
    if (!fallbackUrl || !fallbackUrl.startsWith("/api/image-proxy")) {
        return fallbackUrl;
    }

    const cacheKey = getStableThumbnailCacheKey(url, { width, quality });
    if (!cacheKey) return fallbackUrl;

    const memHit = memoryObjectUrls.get(cacheKey);
    if (memHit) return memHit;

    if (inFlightRequests.has(cacheKey)) {
        return inFlightRequests.get(cacheKey);
    }

    const promise = (async () => {
        try {
            const cache = await openThumbnailCacheStorage();
            if (cache) {
                const cachedResponse = await cache.match(cacheKey);
                if (cachedResponse && cachedResponse.ok) {
                    const blob = await cachedResponse.blob();
                    if (blob.size > 0) {
                        const objectUrl = URL.createObjectURL(blob);
                        setMemoryObjectUrl(cacheKey, objectUrl);
                        return objectUrl;
                    }
                }
            }

            const response = await fetch(fallbackUrl, {
                credentials: "same-origin",
            });
            if (!response.ok) return fallbackUrl;

            const contentType = response.headers.get("content-type") || "";
            if (!contentType.startsWith("image/")) {
                return fallbackUrl;
            }

            const responseForCache = cache ? response.clone() : null;
            const blob = await response.blob();
            if (blob.size === 0) return fallbackUrl;

            if (cache && responseForCache) {
                cache
                    .put(cacheKey, responseForCache)
                    .then(() => pruneCacheStorage(cache))
                    .catch(() => {});
            }

            const objectUrl = URL.createObjectURL(blob);
            setMemoryObjectUrl(cacheKey, objectUrl);
            return objectUrl;
        } catch {
            return fallbackUrl;
        } finally {
            inFlightRequests.delete(cacheKey);
        }
    })();

    inFlightRequests.set(cacheKey, promise);
    return promise;
}

/**
 * Prefetches a list of thumbnail URLs in bounded parallel batches so they are
 * warm in Cache Storage & memory before the user navigates to Home/Apps/Files.
 */
export async function prefetchThumbnails(
    urls = [],
    { width = DEFAULT_WIDTH, quality = DEFAULT_QUALITY, concurrency = 4 } = {},
) {
    if (!canUseClientBlobCache()) return;
    const unique = [];
    const seenKeys = new Set();

    for (const url of urls) {
        if (!url || typeof url !== "string") continue;
        const key = getStableThumbnailCacheKey(url, { width, quality });
        if (!key || seenKeys.has(key) || memoryObjectUrls.has(key)) continue;
        seenKeys.add(key);
        unique.push(url);
    }

    if (unique.length === 0) return;

    let cursor = 0;
    const worker = async () => {
        while (cursor < unique.length) {
            const nextUrl = unique[cursor];
            cursor += 1;
            await resolveCachedThumbnail(nextUrl, { width, quality });
        }
    };

    const workers = Array.from(
        { length: Math.min(concurrency, unique.length) },
        () => worker(),
    );
    await Promise.all(workers);
}

/**
 * Picks the active-theme thumbnail URL from an app or applet record.
 */
export function selectAppThemeImageUrl(record, theme = "light") {
    if (!record || typeof record !== "object") return null;
    const light =
        record.imageLightUrl || record.imageUrl || record.imageDarkUrl;
    const dark = record.imageDarkUrl || record.imageUrl || record.imageLightUrl;
    return theme === "dark" ? dark || light || null : light || dark || null;
}

/**
 * Startup idle prefetcher: fetches the user's app catalog & applets once per
 * session and warms the active theme's thumbnails in the background.
 */
export async function prefetchStartupAppThumbnails({
    theme = "light",
    limit = 24,
} = {}) {
    if (!canUseClientBlobCache()) return;
    const normalizedTheme = theme === "dark" ? "dark" : "light";
    if (prefetchedThemes.has(normalizedTheme)) return;
    prefetchedThemes.add(normalizedTheme);

    try {
        const [appsRes, appletsRes] = await Promise.allSettled([
            fetch("/api/apps", { credentials: "same-origin" }),
            fetch("/api/canvas-applets", { credentials: "same-origin" }),
        ]);

        const urls = [];
        if (appsRes.status === "fulfilled" && appsRes.value.ok) {
            const appsData = await appsRes.value.json();
            const list = Array.isArray(appsData)
                ? appsData
                : Array.isArray(appsData?.apps)
                  ? appsData.apps
                  : [];
            for (const app of list) {
                const img = selectAppThemeImageUrl(app, normalizedTheme);
                if (img) urls.push(img);
            }
        }

        if (appletsRes.status === "fulfilled" && appletsRes.value.ok) {
            const appletsData = await appletsRes.value.json();
            const list = Array.isArray(appletsData?.applets)
                ? appletsData.applets
                : [];
            for (const applet of list) {
                const img = selectAppThemeImageUrl(applet, normalizedTheme);
                if (img) urls.push(img);
            }
        }

        if (urls.length > 0) {
            await prefetchThumbnails(urls.slice(0, limit), {
                width: DEFAULT_WIDTH,
                concurrency: 2,
            });
        }
    } catch {
        // Prefetch is best-effort and must never surface errors.
    }
}

/**
 * React hook returning a cached thumbnail URL (instant blob: URL when warm,
 * otherwise resized WebP /api/image-proxy URL that warms Cache Storage).
 */
export function useCachedThumbnail(
    url,
    { width = DEFAULT_WIDTH, quality = DEFAULT_QUALITY } = {},
) {
    const directThumbUrl = getThumbnailUrl(url, { width, quality });
    const hasCacheStorage =
        typeof window !== "undefined" &&
        "caches" in window &&
        typeof URL?.createObjectURL === "function";
    const isProxied = Boolean(
        directThumbUrl && directThumbUrl.startsWith("/api/image-proxy"),
    );

    const [resolvedUrl, setResolvedUrl] = useState(() => {
        if (!url) return null;
        const memHit = getMemoryCachedThumbnail(url, { width, quality });
        if (memHit) return memHit;
        // When Cache Storage is available, wait ~1-2ms for cache match so we
        // don't fire a duplicate network request for an already-cached image.
        return hasCacheStorage && isProxied ? null : directThumbUrl;
    });

    useEffect(() => {
        if (!url) {
            setResolvedUrl(null);
            return;
        }
        const memHit = getMemoryCachedThumbnail(url, { width, quality });
        if (memHit) {
            setResolvedUrl(memHit);
            return;
        }
        if (!isProxied || !hasCacheStorage) {
            setResolvedUrl(directThumbUrl);
            return;
        }

        let cancelled = false;
        resolveCachedThumbnail(url, { width, quality }).then((cachedUrl) => {
            if (!cancelled) {
                setResolvedUrl(cachedUrl || directThumbUrl);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [url, width, quality, directThumbUrl, hasCacheStorage, isProxied]);

    return resolvedUrl;
}

export async function clearThumbnailCache() {
    for (const objectUrl of memoryObjectUrls.values()) {
        try {
            URL.revokeObjectURL(objectUrl);
        } catch {
            // Ignore
        }
    }
    memoryObjectUrls.clear();
    inFlightRequests.clear();
    prefetchedThemes.clear();
    if (typeof window !== "undefined" && "caches" in window) {
        try {
            await window.caches.delete(CACHE_STORAGE_NAME);
        } catch {
            // Ignore
        }
    }
}
