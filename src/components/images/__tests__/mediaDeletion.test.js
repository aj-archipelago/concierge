import { applyFileMetadata } from "../../../utils/fileMetadataCatalog";
import { createMediaStorageTarget } from "../../../utils/storageTargets";
import { deleteMediaSelection } from "../mediaDeletion";

const metadata = {
    "media/old.mp4": {
        _mediaItem: { _id: "display-row", type: "video", status: "completed" },
    },
};

function options() {
    return {
        deleteMediaItem: jest.fn().mockResolvedValue({ success: true }),
        fetchImpl: jest.fn().mockResolvedValue({ ok: true }),
        storageTarget: createMediaStorageTarget("user-context"),
        origin: "https://concierge.test",
    };
}

test("enriched media retains the selected record and uses media deletion for a missing blob", async () => {
    const file = applyFileMetadata(
        {
            blobPath: "media/old.mp4",
            _mediaItem: {
                _id: "selected-row",
                taskId: "generation-1",
                azureUrl: "https://storage.test/user/media/old.mp4",
            },
        },
        metadata,
    );
    const opts = options();
    const result = await deleteMediaSelection([file], opts);

    expect(file._mediaItem).toMatchObject({
        _id: "selected-row",
        taskId: "generation-1",
    });
    expect(opts.deleteMediaItem).toHaveBeenCalledWith("generation-1");
    expect(opts.fetchImpl).not.toHaveBeenCalled();
    expect(result.deletedFiles).toEqual([file]);
});

test("storage-listed media can use the task identity supplied by the catalog", async () => {
    const file = applyFileMetadata(
        { blobPath: "media/upload.png" },
        { "media/upload.png": { _mediaItem: { taskId: "upload-1" } } },
    );
    const opts = options();
    await deleteMediaSelection([file], opts);
    expect(opts.deleteMediaItem).toHaveBeenCalledWith("upload-1");
    expect(opts.fetchImpl).not.toHaveBeenCalled();
});

test("mixed bulk deletion attempts every file and preserves confirmed successes", async () => {
    const files = [
        { taskId: "generation-ok" },
        { taskId: "generation-failed" },
        { blobPath: "media/upload.png" },
    ];
    const opts = options();
    opts.deleteMediaItem.mockImplementation(async (id) => {
        if (id === "generation-failed") throw new Error("Service unavailable");
    });
    await expect(deleteMediaSelection(files, opts)).rejects.toMatchObject({
        results: {
            deletedFiles: [files[0], files[2]],
            failedFiles: [files[1]],
        },
    });
    const request = new URL(opts.fetchImpl.mock.calls[0][0]);
    expect(request.pathname).toBe("/api/files/delete");
    expect(Object.fromEntries(request.searchParams)).toMatchObject({
        blobPath: "media/upload.png",
        userId: "user-context",
        fileScope: "media",
    });
});

test.each([403, 404, 500])(
    "raw-file HTTP %i remains a retryable failure",
    async (status) => {
        const file = { blobPath: "media/upload.png", hash: "same-content" };
        const opts = options();
        opts.fetchImpl.mockResolvedValue({ ok: false, status });
        await expect(deleteMediaSelection([file], opts)).rejects.toMatchObject({
            results: { deletedFiles: [], failedFiles: [file] },
        });
        expect(opts.fetchImpl).toHaveBeenCalledTimes(1);
    },
);
