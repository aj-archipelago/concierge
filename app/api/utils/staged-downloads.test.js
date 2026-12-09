/** @jest-environment node */
import { readFile, access } from "node:fs/promises";
import { stageDownloads } from "./staged-downloads.mjs";

test("stages downloads sequentially with exact bytes and removes temporary files", async () => {
    let active = 0;
    let peak = 0;
    const staged = await stageDownloads(["first", "second"], {
        maxBytes: 100,
        fetchFile: async (text) => {
            active++;
            peak = Math.max(peak, active);
            return {
                filename: `${text}.txt`,
                response: new Response(
                    new ReadableStream({
                        start(controller) {
                            controller.enqueue(new TextEncoder().encode(text));
                            setTimeout(() => {
                                active--;
                                controller.close();
                            }, 10);
                        },
                    }),
                ),
            };
        },
    });
    try {
        expect(peak).toBe(1);
        expect(staged.totalBytes).toBe(11);
        expect(
            await Promise.all(
                staged.files.map((file) => readFile(file.path, "utf8")),
            ),
        ).toEqual(["first", "second"]);
    } finally {
        await staged.cleanup();
    }
    await expect(access(staged.files[0].path)).rejects.toMatchObject({
        code: "ENOENT",
    });
});

test("rejects a chunked oversized file while reading and cancels the producer", async () => {
    const cancelled = jest.fn();
    let readBytes = 0;
    await expect(
        stageDownloads(["large"], {
            maxBytes: 100_000,
            fetchFile: async () => ({
                filename: "large.bin",
                response: new Response(
                    new ReadableStream({
                        pull(controller) {
                            readBytes += 16_384;
                            controller.enqueue(new Uint8Array(16_384));
                        },
                        cancel: cancelled,
                    }),
                ),
            }),
        }),
    ).rejects.toMatchObject({ code: "DOWNLOAD_SIZE_LIMIT" });
    expect(cancelled).toHaveBeenCalled();
    expect(readBytes).toBeLessThan(1_000_000);
});

test("enforces the combined limit across files before reading a declared oversized body", async () => {
    const cancelled = jest.fn();
    await expect(
        stageDownloads([1, 2], {
            maxBytes: 10,
            fetchFile: async (index) => ({
                filename: `${index}.txt`,
                response:
                    index === 1
                        ? new Response("123456")
                        : new Response(
                              new ReadableStream({ cancel: cancelled }),
                              { headers: { "content-length": "6" } },
                          ),
            }),
        }),
    ).rejects.toMatchObject({ code: "DOWNLOAD_SIZE_LIMIT" });
    expect(cancelled).toHaveBeenCalledTimes(1);
});

test("an aborted client cancels an in-progress download", async () => {
    const controller = new AbortController();
    const cancelled = jest.fn();
    await expect(
        stageDownloads([1], {
            maxBytes: 100,
            signal: controller.signal,
            fetchFile: async () => ({
                filename: "test.txt",
                response: new Response(
                    new ReadableStream({
                        start(stream) {
                            stream.enqueue(new Uint8Array(1));
                            setTimeout(() => controller.abort(), 10);
                        },
                        cancel: cancelled,
                    }),
                ),
            }),
        }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(cancelled).toHaveBeenCalledTimes(1);
});

test("bounds simultaneous batches until cleanup and releases each slot only once", async () => {
    const options = {
        maxBytes: 10,
        fetchFile: async () => ({
            filename: "a.txt",
            response: new Response("a"),
        }),
    };
    const first = await stageDownloads([1], options);
    const second = await stageDownloads([1], options);
    let replacement;
    try {
        await expect(stageDownloads([1], options)).rejects.toMatchObject({
            code: "DOWNLOAD_BUSY",
            status: 429,
        });
        await first.cleanup();
        await first.cleanup();
        replacement = await stageDownloads([1], options);
        await expect(stageDownloads([1], options)).rejects.toMatchObject({
            code: "DOWNLOAD_BUSY",
        });
    } finally {
        await first.cleanup();
        await second.cleanup();
        await replacement?.cleanup();
    }
});
