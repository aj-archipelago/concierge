/**
 * @jest-environment node
 */

jest.mock("../../utils/auth.js", () => ({
    getCurrentUser: jest.fn(),
}));

jest.mock("../../models/media-item.mjs", () => ({
    __esModule: true,
    default: {
        findOne: jest.fn(),
        deleteOne: jest.fn(),
    },
}));

jest.mock("../../utils/media-service-utils.js", () => ({
    checkMediaFile: jest.fn(),
    deleteMediaFile: jest.fn(),
}));

jest.mock("../../../../src/utils/storageTargets.js", () => {
    const actual = jest.requireActual(
        "../../../../src/utils/storageTargets.js",
    );
    return {
        ...actual,
        createMediaStorageTarget: jest.fn((contextId) =>
            actual.createMediaStorageTarget(contextId),
        ),
    };
});

const { DELETE } = require("./route");
const { getCurrentUser } = require("../../utils/auth.js");
const MediaItem = require("../../models/media-item.mjs").default;
const {
    checkMediaFile,
    deleteMediaFile,
} = require("../../utils/media-service-utils.js");
const {
    createMediaStorageTarget,
} = require("../../../../src/utils/storageTargets.js");

describe("media item delete route", () => {
    const originalWarn = console.warn;

    beforeEach(() => {
        jest.clearAllMocks();
        console.warn = jest.fn();
        getCurrentUser.mockResolvedValue({
            _id: "user-1",
            contextId: "ctx-1",
        });
        checkMediaFile.mockImplementation(({ blobPath, hash }) => {
            if (String(blobPath || "").includes("video-frame-references")) {
                return Promise.resolve({
                    blobPath,
                    hash: `${blobPath}-hash`,
                    url: `https://example.test/${blobPath}`,
                });
            }
            return Promise.resolve({
                blobPath: blobPath || "media/video.mp4",
                hash: hash || "video-hash",
                url: "https://example.test/video.mp4",
            });
        });
        deleteMediaFile.mockResolvedValue({ deleted: true });
        MediaItem.deleteOne.mockResolvedValue({ deletedCount: 1 });
    });

    afterAll(() => {
        console.warn = originalWarn;
    });

    it("removes only the owned library record when its stored file is already absent", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "owned-row",
            taskId: "missing-file",
            type: "image",
            blobPath: "media/missing.png",
        });
        checkMediaFile.mockResolvedValue(null);
        const response = await DELETE({}, { params: { id: "missing-file" } });
        expect(response.status).toBe(200);
        expect(MediaItem.findOne).toHaveBeenCalledWith({
            user: "user-1",
            taskId: "missing-file",
        });
        expect(deleteMediaFile).not.toHaveBeenCalled();
        expect(MediaItem.deleteOne).toHaveBeenCalledWith({ _id: "owned-row" });
    });

    it("keeps the library record when storage confirms the file still exists after a failed delete", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "owned-row",
            taskId: "storage-error",
            type: "image",
            blobPath: "media/retained.png",
        });
        deleteMediaFile.mockResolvedValue(null);
        const response = await DELETE({}, { params: { id: "storage-error" } });
        expect(response.status).toBe(502);
        expect(MediaItem.deleteOne).not.toHaveBeenCalled();
    });

    it("retains the library record when the initial lookup fails", async () => {
        const log = jest.spyOn(console, "error").mockImplementation(() => {});
        try {
            MediaItem.findOne.mockResolvedValue({
                _id: "owned-row",
                taskId: "outage",
                type: "image",
                blobPath: "media/file.png",
            });
            checkMediaFile.mockRejectedValue(new Error("storage unavailable"));
            const response = await DELETE({}, { params: { id: "outage" } });
            expect(response.status).toBe(500);
            expect(checkMediaFile).toHaveBeenCalledWith(
                expect.objectContaining({
                    throwOnError: true,
                    fallbackToHash: false,
                }),
            );
            expect(deleteMediaFile).not.toHaveBeenCalled();
            expect(MediaItem.deleteOne).not.toHaveBeenCalled();
        } finally {
            log.mockRestore();
        }
    });

    it("deletes the linked video thumbnail when deleting the source media item", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "media-1",
            user: "user-1",
            taskId: "task-1",
            type: "video",
            blobPath: "media/video.mp4",
            hash: "video-hash",
            thumbnailBlobPath: "media/video-thumbnails/thumbnail-task-1.jpg",
            thumbnailHash: "thumb-hash",
        });

        const response = await DELETE(
            {},
            {
                params: {
                    id: "task-1",
                },
            },
        );
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ success: true });
        expect(createMediaStorageTarget).toHaveBeenCalledWith("ctx-1");
        expect(deleteMediaFile).toHaveBeenCalledTimes(4);
        expect(deleteMediaFile).toHaveBeenNthCalledWith(1, {
            blobPath: "media/video.mp4",
            hash: "video-hash",
            storageTarget: {
                kind: "media",
                userContextId: "ctx-1",
            },
        });
        expect(deleteMediaFile).toHaveBeenNthCalledWith(2, {
            blobPath: "media/video-thumbnails/thumbnail-task-1.jpg",
            hash: "thumb-hash",
            storageTarget: {
                kind: "media",
                userContextId: "ctx-1",
            },
        });
        expect(deleteMediaFile).toHaveBeenNthCalledWith(3, {
            blobPath: "media/video-frame-references/video.start_frame.jpg",
            hash: "media/video-frame-references/video.start_frame.jpg-hash",
            storageTarget: {
                kind: "media",
                userContextId: "ctx-1",
            },
            fallbackToHash: false,
        });
        expect(deleteMediaFile).toHaveBeenNthCalledWith(4, {
            blobPath: "media/video-frame-references/video.end_frame.jpg",
            hash: "media/video-frame-references/video.end_frame.jpg-hash",
            storageTarget: {
                kind: "media",
                userContextId: "ctx-1",
            },
            fallbackToHash: false,
        });
        expect(MediaItem.deleteOne).toHaveBeenCalledWith({ _id: "media-1" });
    });

    it("does not block source deletion if thumbnail cleanup fails", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "media-1",
            user: "user-1",
            taskId: "task-1",
            type: "video",
            blobPath: "media/video.mp4",
            hash: "video-hash",
            thumbnailBlobPath: "media/video-thumbnails/thumbnail-task-1.jpg",
            thumbnailHash: "thumb-hash",
        });
        deleteMediaFile
            .mockResolvedValueOnce({ deleted: true })
            .mockResolvedValueOnce(null);

        const response = await DELETE(
            {},
            {
                params: {
                    id: "task-1",
                },
            },
        );
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toEqual({ success: true });
        expect(MediaItem.deleteOne).toHaveBeenCalledWith({ _id: "media-1" });
        expect(console.warn).toHaveBeenCalledWith(
            "Media thumbnail delete failed; removing DB row anyway.",
            {
                taskId: "task-1",
                thumbnailHash: "thumb-hash",
                thumbnailBlobPath:
                    "media/video-thumbnails/thumbnail-task-1.jpg",
            },
        );
    });

    it("passes ensureBackup: false on all delete existence checks and skips absent thumbnails", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "media-2",
            user: "user-1",
            taskId: "task-2",
            type: "video",
            blobPath: "media/clip.mp4",
            hash: "clip-hash",
            thumbnailBlobPath: "media/video-thumbnails/thumbnail-task-2.jpg",
            thumbnailHash: "thumb-2",
        });
        checkMediaFile
            .mockResolvedValueOnce({
                blobPath: "media/clip.mp4",
                hash: "clip-hash",
                url: "https://example.test/media/clip.mp4",
            })
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValue(null);
        deleteMediaFile.mockResolvedValueOnce(null);

        const response = await DELETE({}, { params: { id: "task-2" } });

        expect(response.status).toBe(200);
        expect(checkMediaFile).toHaveBeenCalled();
        for (const [callArgs] of checkMediaFile.mock.calls) {
            expect(callArgs.ensureBackup).toBe(false);
        }
        expect(deleteMediaFile).toHaveBeenCalledTimes(1);
        expect(deleteMediaFile).toHaveBeenCalledWith(
            expect.objectContaining({ blobPath: "media/clip.mp4" }),
        );
        expect(MediaItem.deleteOne).toHaveBeenCalledWith({ _id: "media-2" });
    });

    it("routes legacy root-level media blobs with fileScope all instead of media", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "legacy-root",
            user: "user-1",
            taskId: "task-legacy",
            type: "image",
            blobPath: "mnr9lljf-1ns.webp",
            hash: "legacy-hash",
        });

        const response = await DELETE({}, { params: { id: "task-legacy" } });

        expect(response.status).toBe(200);
        expect(checkMediaFile).toHaveBeenCalledWith(
            expect.objectContaining({
                blobPath: "mnr9lljf-1ns.webp",
                storageTarget: expect.objectContaining({
                    kind: "agent-context",
                    contextId: "ctx-1",
                    fileScope: "all",
                }),
            }),
        );
        expect(deleteMediaFile).toHaveBeenCalledWith(
            expect.objectContaining({
                blobPath: "mnr9lljf-1ns.webp",
                hash: "legacy-hash",
                storageTarget: expect.objectContaining({
                    kind: "agent-context",
                    contextId: "ctx-1",
                    fileScope: "all",
                }),
            }),
        );
        expect(MediaItem.deleteOne).toHaveBeenCalledWith({
            _id: "legacy-root",
        });
    });

    it("routes non-media folder items and custom outputFolder items by blobPath", async () => {
        MediaItem.findOne
            .mockResolvedValueOnce({
                _id: "applet-item",
                user: "user-1",
                taskId: "task-applet",
                type: "image",
                blobPath: "applets/banner.png",
            })
            .mockResolvedValueOnce({
                _id: "custom-folder-item",
                user: "user-1",
                taskId: "task-custom",
                type: "image",
                blobPath: "projects/campaign/still.png",
            });

        const appletResponse = await DELETE(
            {},
            { params: { id: "task-applet" } },
        );
        expect(appletResponse.status).toBe(200);
        expect(deleteMediaFile).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
                blobPath: "applets/banner.png",
                storageTarget: expect.objectContaining({
                    kind: "applet-global",
                    contextId: "ctx-1",
                    fileScope: "applets",
                }),
            }),
        );

        const customResponse = await DELETE(
            {},
            { params: { id: "task-custom" } },
        );
        expect(customResponse.status).toBe(200);
        expect(deleteMediaFile).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                blobPath: "projects/campaign/still.png",
                storageTarget: expect.objectContaining({
                    kind: "agent-context",
                    contextId: "ctx-1",
                    fileScope: "all",
                }),
            }),
        );
    });

    it("re-routes delete and post-delete verification using the canonical blobPath returned by lookup", async () => {
        MediaItem.findOne.mockResolvedValue({
            _id: "hash-only-legacy",
            user: "user-1",
            taskId: "task-hash-only",
            type: "image",
            hash: "abc123",
        });
        checkMediaFile
            .mockResolvedValueOnce({
                blobPath: "mnr9lljf-1ns.webp",
                hash: "abc123",
                url: "https://example.test/ctx-1/mnr9lljf-1ns.webp",
            })
            .mockResolvedValueOnce(null);
        deleteMediaFile.mockResolvedValueOnce(null);

        const response = await DELETE({}, { params: { id: "task-hash-only" } });

        expect(response.status).toBe(200);
        expect(checkMediaFile).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
                hash: "abc123",
                storageTarget: {
                    kind: "media",
                    userContextId: "ctx-1",
                },
            }),
        );
        expect(deleteMediaFile).toHaveBeenCalledWith(
            expect.objectContaining({
                blobPath: "mnr9lljf-1ns.webp",
                storageTarget: expect.objectContaining({
                    kind: "agent-context",
                    contextId: "ctx-1",
                    fileScope: "all",
                }),
            }),
        );
        expect(checkMediaFile).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                blobPath: "mnr9lljf-1ns.webp",
                storageTarget: expect.objectContaining({
                    kind: "agent-context",
                    contextId: "ctx-1",
                    fileScope: "all",
                }),
            }),
        );
    });
});
