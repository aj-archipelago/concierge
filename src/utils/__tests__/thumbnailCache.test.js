import {
    clearThumbnailCache,
    getStableThumbnailCacheKey,
    getThumbnailUrl,
    resolveCachedThumbnail,
    selectAppThemeImageUrl,
} from "../thumbnailCache";

describe("thumbnailCache", () => {
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    beforeEach(async () => {
        await clearThumbnailCache();
        URL.createObjectURL = jest.fn(() => "blob:thumb-1");
        URL.revokeObjectURL = jest.fn();
    });

    afterEach(() => {
        URL.createObjectURL = origCreateObjectURL;
        URL.revokeObjectURL = origRevokeObjectURL;
        delete window.caches;
        jest.restoreAllMocks();
    });

    it("wraps Azure blob URLs with resized WebP params and keeps static paths untouched", () => {
        const blobUrl =
            "https://examplefiles.blob.core.windows.net/cortexfiles/assets/123/cover.png?sig=abc";
        const thumbUrl = getThumbnailUrl(blobUrl, { width: 400 });
        expect(thumbUrl).toContain("/api/image-proxy?url=");
        expect(thumbUrl).toContain("w=480");
        expect(thumbUrl).toContain("fmt=webp");

        expect(getThumbnailUrl("/icons/chat.svg", { width: 480 })).toBe(
            "/icons/chat.svg",
        );
    });

    it("produces identical SAS-free cache keys when Azure SAS tokens rotate", () => {
        const url1 =
            "https://examplefiles.blob.core.windows.net/cortexfiles/users/u1/photo.png?se=2026-01-01&sig=FIRST";
        const url2 =
            "https://examplefiles.blob.core.windows.net/cortexfiles/users/u1/photo.png?se=2026-06-01&sig=SECOND";
        expect(getStableThumbnailCacheKey(url1, { width: 480 })).toBe(
            getStableThumbnailCacheKey(url2, { width: 480 }),
        );
    });

    it("serves from Cache Storage on rotated SAS token without hitting the network", async () => {
        const store = new Map();
        const mockCache = {
            match: jest.fn(async (key) => store.get(key)),
            put: jest.fn(async (key, res) => {
                store.set(key, res);
            }),
            keys: jest.fn(async () => [...store.keys()]),
            delete: jest.fn(async (key) => store.delete(key)),
        };
        window.caches = {
            open: jest.fn(async () => mockCache),
            delete: jest.fn(async () => true),
        };

        const fakeBlob = new Blob(["webp-bytes"], { type: "image/webp" });
        const fakeResponse = {
            ok: true,
            headers: { get: () => "image/webp" },
            blob: async () => fakeBlob,
            clone: () => fakeResponse,
        };
        const fetchSpy = jest
            .spyOn(global, "fetch")
            .mockResolvedValue(fakeResponse);

        const url1 =
            "https://examplefiles.blob.core.windows.net/cortexfiles/users/u1/card.png?sig=OLD";
        const url2 =
            "https://examplefiles.blob.core.windows.net/cortexfiles/users/u1/card.png?sig=NEW";

        const first = await resolveCachedThumbnail(url1, { width: 480 });
        expect(first).toBe("blob:thumb-1");
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        // Even with a brand-new SAS token, memory/Cache Storage hit avoids a second fetch!
        const second = await resolveCachedThumbnail(url2, { width: 480 });
        expect(second).toBe("blob:thumb-1");
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("selects the active theme image URL cleanly", () => {
        const app = {
            imageLightUrl: "https://example.com/light.png",
            imageDarkUrl: "https://example.com/dark.png",
        };
        expect(selectAppThemeImageUrl(app, "dark")).toBe(
            "https://example.com/dark.png",
        );
        expect(selectAppThemeImageUrl(app, "light")).toBe(
            "https://example.com/light.png",
        );
    });
});
