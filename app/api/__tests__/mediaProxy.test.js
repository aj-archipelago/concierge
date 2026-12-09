/** @jest-environment node */
import { inflateRawSync } from "node:zlib";
import archiver from "archiver";
import { stageDownloads } from "../utils/staged-downloads.mjs";
import { POST } from "../media-proxy/route.js";
import {
    fetchAllowedBlobUrl,
    fetchShortLivedUrl,
} from "../utils/llm-file-utils.js";
jest.mock("archiver", () => jest.fn(jest.requireActual("archiver")));
jest.mock("../utils/staged-downloads.mjs", () => {
    const actual = jest.requireActual("../utils/staged-downloads.mjs");
    return {
        stageDownloads: jest.fn(async (...args) => {
            const staged = await actual.stageDownloads(...args);
            staged.cleanup = jest.fn(staged.cleanup);
            return staged;
        }),
    };
});
jest.mock("../utils/auth.js", () => ({
    getCurrentUser: jest.fn(async () => ({ _id: "user", contextId: "ctx" })),
}));
jest.mock("../utils/llm-file-utils.js", () => ({
    fetchAllowedBlobUrl: jest.fn(),
    fetchShortLivedUrl: jest.fn(),
    extractBlobPathFromUrl: jest.fn(() => "files/test.txt"),
    extractHashFromBlobUrl: jest.fn(() => null),
    validateAllowedBlobUrl: jest.fn(),
    sanitizeFilename: (name) => name,
}));

// Read the standard ZIP central directory to verify a consumer can extract the
// streamed archive, including entries with data descriptors.
function unzip(bytes) {
    const files = {};
    const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    let offset = bytes.readUInt32LE(end + 16);
    for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
        const length = bytes.readUInt16LE(offset + 28);
        const name = bytes
            .subarray(offset + 46, offset + 46 + length)
            .toString();
        const local = bytes.readUInt32LE(offset + 42);
        const start =
            local +
            30 +
            bytes.readUInt16LE(local + 26) +
            bytes.readUInt16LE(local + 28);
        const data = bytes.subarray(
            start,
            start + bytes.readUInt32LE(offset + 20),
        );
        files[name] = (
            bytes.readUInt16LE(offset + 10) === 8 ? inflateRawSync(data) : data
        ).toString();
        offset +=
            46 +
            length +
            bytes.readUInt16LE(offset + 30) +
            bytes.readUInt16LE(offset + 32);
    }
    return files;
}
const request = (body) =>
    new Request("http://localhost/api/media-proxy", {
        method: "POST",
        body: JSON.stringify(body),
    });
beforeEach(() => jest.clearAllMocks());

test("streams a valid ZIP, renews expired URLs, and keeps successful files", async () => {
    fetchAllowedBlobUrl
        .mockResolvedValueOnce(new Response("expired", { status: 403 }))
        .mockResolvedValueOnce(
            new Response("first file", {
                headers: { "content-type": "text/plain" },
            }),
        )
        .mockResolvedValueOnce(new Response("missing", { status: 404 }))
        .mockResolvedValueOnce(new Response("second file"));
    fetchShortLivedUrl.mockResolvedValue({
        url: "https://storage.example/fresh",
    });
    const response = await POST(
        request({
            files: [
                { url: "https://storage.example/a", filename: "first.txt" },
                { url: "https://storage.example/missing" },
                { url: "https://storage.example/b", filename: "second.txt" },
            ],
        }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(unzip(Buffer.from(await response.arrayBuffer()))).toEqual({
        "first.txt": "first file",
        "second.txt": "second file",
    });
    expect(fetchShortLivedUrl).toHaveBeenCalledWith({
        blobPath: "files/test.txt",
        hash: null,
        contextId: "ctx",
    });
});

test("rejects oversized downloads before consuming their body", async () => {
    const cancel = jest.fn();
    fetchAllowedBlobUrl.mockResolvedValueOnce(
        new Response(new ReadableStream({ cancel }), {
            headers: { "content-length": String(2 * 1024 ** 3) },
        }),
    );
    const response = await POST(
        request({ urls: ["https://storage.example/large.mp4"] }),
    );
    expect(response.status).toBe(400);
    expect(cancel).toHaveBeenCalledTimes(1);
});

test("a cancelled ZIP consumer closes the archive and cleans temporary files", async () => {
    fetchAllowedBlobUrl.mockResolvedValueOnce(new Response("download content"));
    const response = await POST(
        request({ urls: ["https://storage.example/file"] }),
    );
    const archive = archiver.mock.results[0].value;
    const staged = await stageDownloads.mock.results[0].value;
    // Readable.toWeb cancellation emits AbortError before closing the archive.
    const closed = new Promise((resolve) => archive.once("close", resolve));
    await response.body.cancel();
    await closed;
    expect(staged.cleanup).toHaveBeenCalled();
    await staged.cleanup.mock.results[0].value;
});

test("archive construction failure cleans staged files", async () => {
    archiver.mockImplementationOnce(() => {
        throw new Error("archive setup failed");
    });
    fetchAllowedBlobUrl.mockResolvedValueOnce(new Response("download content"));
    const response = await POST(
        request({ urls: ["https://storage.example/file"] }),
    );
    expect(response.status).toBe(500);
    const staged = await stageDownloads.mock.results[0].value;
    expect(staged.cleanup).toHaveBeenCalledTimes(1);
    await staged.cleanup.mock.results[0].value;
});
