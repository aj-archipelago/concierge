import sharp from "sharp";
import {
    MAX_CONCURRENT_RESIZES,
    buildWebpThumbnail,
    getStableBlobCacheKey,
    isResizableImageContentType,
    parseThumbnailParams,
    runCoalescedThumbnailResize,
    serverThumbnailCache,
} from "../thumbnail-cache";

describe("thumbnail-cache", () => {
    beforeEach(() => {
        serverThumbnailCache.clear();
    });

    it("snaps requested widths to allowed buckets and clamps quality", () => {
        expect(parseThumbnailParams(new URLSearchParams(""))).toBeNull();
        expect(parseThumbnailParams(new URLSearchParams("w=200&q=85"))).toEqual(
            {
                width: 320,
                quality: 85,
                format: "webp",
            },
        );
        expect(
            parseThumbnailParams(new URLSearchParams("w=2000&q=10")),
        ).toEqual({
            width: 960,
            quality: 40,
            format: "webp",
        });
    });

    it("builds identical stable cache keys across rotating SAS tokens", () => {
        const keyA = getStableBlobCacheKey(
            "https://examplefiles.blob.core.windows.net/cortexfiles/assets/abc/card-art-dark-1.png?se=2026-01-01&sig=AAA",
            { width: 480, quality: 78, format: "webp" },
        );
        const keyB = getStableBlobCacheKey(
            "https://examplefiles.blob.core.windows.net/cortexfiles/assets/abc/card-art-dark-1.png?se=2026-12-31&sig=ZZZ",
            { width: 480, quality: 78, format: "webp" },
        );
        expect(keyA).toBe(keyB);
        expect(keyA).not.toContain("sig=");
    });

    it("resizes PNG images to compact WebP buffers with deterministic ETags", async () => {
        expect(isResizableImageContentType("image/png; charset=utf-8")).toBe(
            true,
        );
        expect(isResizableImageContentType("image/svg+xml")).toBe(false);
        expect(isResizableImageContentType("video/mp4")).toBe(false);

        const sourcePng = await sharp({
            create: {
                width: 1200,
                height: 800,
                channels: 4,
                background: { r: 24, g: 112, b: 220, alpha: 1 },
            },
        })
            .png()
            .toBuffer();

        const thumb = await buildWebpThumbnail(sourcePng, {
            width: 320,
            quality: 78,
        });
        expect(thumb.contentType).toBe("image/webp");
        expect(thumb.etag).toMatch(/^W\/"[a-f0-9]{16}"$/);

        const meta = await sharp(thumb.buffer).metadata();
        expect(meta.format).toBe("webp");
        expect(meta.width).toBe(320);

        serverThumbnailCache.set("k1", thumb);
        expect(serverThumbnailCache.get("k1")).toBe(thumb);
    });

    it("coalesces duplicate in-flight resizes and sheds immediately past MAX_CONCURRENT_RESIZES", async () => {
        const resolvers = [];
        const makePendingTask = () =>
            new Promise((resolve) => {
                resolvers.push(() =>
                    resolve({
                        buffer: Buffer.from("webp"),
                        contentType: "image/webp",
                        etag: 'W/"abc"',
                    }),
                );
            });

        // Fill all concurrency slots
        const pending = [];
        for (let i = 0; i < MAX_CONCURRENT_RESIZES; i += 1) {
            pending.push(
                runCoalescedThumbnailResize(`key-${i}`, makePendingTask),
            );
        }

        // Duplicate request for key-0 coalesces into the existing in-flight job
        const duplicateTask = jest.fn(makePendingTask);
        const coalescedPromise = runCoalescedThumbnailResize(
            "key-0",
            duplicateTask,
        );
        expect(duplicateTask).not.toHaveBeenCalled();

        // A brand-new key while saturated sheds immediately without running taskFn
        const shedTask = jest.fn(makePendingTask);
        const shedResult = await runCoalescedThumbnailResize(
            "key-overflow",
            shedTask,
        );
        expect(shedResult.shed).toBe(true);
        expect(shedTask).not.toHaveBeenCalled();

        // Resolve all in-flight jobs and verify coalesced caller gets the result
        resolvers.forEach((fn) => fn());
        await Promise.all(pending);
        const coalesced = await coalescedPromise;
        expect(coalesced.shed).toBe(false);
        expect(coalesced.coalesced).toBe(true);
        expect(coalesced.thumb?.contentType).toBe("image/webp");
    });
});
