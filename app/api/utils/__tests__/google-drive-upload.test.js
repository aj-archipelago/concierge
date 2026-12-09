/** @jest-environment node */
import {
    resolveGoogleUploadSource,
    validateUploadSource,
} from "../google-drive-upload.mjs";
import File from "../../models/file.js";
import MediaItem from "../../models/media-item.mjs";
import { checkMediaFile } from "../media-service-utils.js";
import { fetchPublicFileBytes } from "../publicMediaUrlValidation.js";

jest.mock("../../models/file.js", () => ({
    __esModule: true,
    default: { findOne: jest.fn() },
}));
jest.mock("../../models/media-item.mjs", () => ({
    __esModule: true,
    default: { findOne: jest.fn() },
}));
jest.mock("../media-service-utils.js", () => ({ checkMediaFile: jest.fn() }));
jest.mock("../publicMediaUrlValidation.js", () => ({
    fetchPublicFileBytes: jest.fn(async () => Buffer.from("bytes")),
}));
jest.mock("../connector-store.mjs", () => ({
    connectorError: (code, status) =>
        Object.assign(new Error(code), { code, status }),
}));
const user = { _id: "owner", contextId: "owner-context" };
const id = "a".repeat(24);
beforeEach(() => jest.clearAllMocks());
it("resolves file and media IDs only for the executing owner", async () => {
    File.findOne.mockReturnValue({ lean: async () => null });
    await expect(
        resolveGoogleUploadSource({ fileId: id }, user),
    ).rejects.toThrow("google_upload_source_unavailable");
    expect(File.findOne).toHaveBeenCalledWith({ _id: id, owner: "owner" });
    MediaItem.findOne.mockReturnValue({
        lean: async () => ({ url: "https://files.example/owned.png" }),
    });
    await resolveGoogleUploadSource({ mediaId: id }, user);
    expect(MediaItem.findOne).toHaveBeenCalledWith({
        _id: id,
        user: "owner",
        status: "completed",
    });
});
it("resolves blob paths only in the user's storage and applies the byte cap", async () => {
    checkMediaFile.mockResolvedValue({
        url: "https://files.example/renewed.png",
    });
    await resolveGoogleUploadSource({ blobPath: "images/generated.png" }, user);
    expect(checkMediaFile.mock.calls[0][0]).toMatchObject({
        blobPath: "images/generated.png",
        storageTarget: { contextId: "owner-context" },
    });
    expect(fetchPublicFileBytes).toHaveBeenCalledWith(
        "https://files.example/renewed.png",
        { maxBytes: 25 * 1024 * 1024 },
    );
});
it("rejects server paths, credential URLs and ambiguous or forged source fields", () => {
    for (const source of [
        { path: "/etc/passwd" },
        { url: "file:///etc/passwd" },
        { url: "https://user:pass@example.com/a" },
        { fileId: id, url: "https://example.com/a" },
        { fileId: "invalid" },
        { url: "https://example.com/a", contextId: "victim" },
    ])
        expect(() => validateUploadSource(source)).toThrow(
            "google_upload_source_required",
        );
});
it("redacts source errors and preserves the too-large error", async () => {
    fetchPublicFileBytes.mockRejectedValueOnce(new Error("secret signed-url"));
    await expect(
        resolveGoogleUploadSource({ url: "https://files.example/a" }, user),
    ).rejects.toThrow("google_upload_source_unavailable");
    fetchPublicFileBytes.mockRejectedValueOnce(
        new Error("file_source_too_large"),
    );
    await expect(
        resolveGoogleUploadSource({ url: "https://files.example/a" }, user),
    ).rejects.toThrow("google_file_too_large");
});
