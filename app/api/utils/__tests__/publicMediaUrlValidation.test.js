/**
 * @jest-environment node
 */

jest.mock("node:dns/promises", () => ({
    lookup: jest.fn(),
}));
jest.mock("node:http", () => ({
    request: jest.fn(),
}));
jest.mock("node:https", () => ({
    request: jest.fn(),
}));

const { EventEmitter } = require("node:events");
const { lookup } = require("node:dns/promises");
const { request: httpRequest } = require("node:http");
const { request: httpsRequest } = require("node:https");
const {
    validatePublicMediaUrl,
    probePublicMediaUrl,
} = require("../publicMediaUrlValidation.js");

function mockRequestSequence(requestMock, responses) {
    requestMock.mockImplementation((options, callback) => {
        const response = responses.shift() || { statusCode: 200 };
        const req = new EventEmitter();
        req.setTimeout = jest.fn();
        req.destroy = jest.fn((error) => {
            if (error) req.emit("error", error);
        });
        req.end = jest.fn(() => {
            if (response.error) {
                req.emit("error", response.error);
                return;
            }

            const res = new EventEmitter();
            res.statusCode = response.statusCode;
            res.headers = response.headers || {};
            res.resume = jest.fn();
            res.destroy = jest.fn();
            callback(res);
        });
        return req;
    });
}

describe("validatePublicMediaUrl", () => {
    const originalEnv = process.env;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.useRealTimers();
        process.env = { ...originalEnv, NODE_ENV: "test" };
        lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
        httpRequest.mockReset();
        httpsRequest.mockReset();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    test("accepts public http and https URLs outside production", async () => {
        await expect(
            validatePublicMediaUrl("https://example.com/video.mp4"),
        ).resolves.toEqual({
            ok: true,
            url: "https://example.com/video.mp4",
        });
        await expect(
            validatePublicMediaUrl("http://example.com/video.mp4"),
        ).resolves.toEqual({
            ok: true,
            url: "http://example.com/video.mp4",
        });
    });

    test("requires https in production", async () => {
        process.env.NODE_ENV = "production";

        await expect(
            validatePublicMediaUrl("http://example.com/video.mp4"),
        ).resolves.toMatchObject({ ok: false });
        await expect(
            validatePublicMediaUrl("https://example.com/video.mp4"),
        ).resolves.toMatchObject({ ok: true });
    });

    test("rejects literal private, loopback, and link-local hosts", async () => {
        for (const url of [
            "file:///etc/passwd",
            "http://localhost:3000/video.mp4",
            "http://127.0.0.1/video.mp4",
            "http://10.0.0.4/video.mp4",
            "http://169.254.169.254/latest/meta-data",
            "http://192.0.2.10/video.mp4",
            "http://198.51.100.10/video.mp4",
            "http://203.0.113.10/video.mp4",
            "http://224.0.0.1/video.mp4",
            "http://255.255.255.255/video.mp4",
            "http://[::1]/video.mp4",
            "http://[fe80::1]/video.mp4",
            "http://[fe90::1]/video.mp4",
            "http://[febf::1]/video.mp4",
            "http://[ff00::1]/video.mp4",
            "http://[2001:db8::1]/video.mp4",
            "http://[::127.0.0.1]/video.mp4",
            "http://[::10.0.0.4]/video.mp4",
            "http://[::7f00:1]/video.mp4",
            "http://[::ffff:127.0.0.1]/video.mp4",
        ]) {
            await expect(validatePublicMediaUrl(url)).resolves.toMatchObject({
                ok: false,
            });
        }
    });

    test.each(["10.0.0.4", "224.0.0.1", "2001:db8::1", "ff00::1"])(
        "rejects hostnames resolving to non-public address %s",
        async (address) => {
            lookup.mockResolvedValueOnce([
                { address, family: address.includes(":") ? 6 : 4 },
            ]);

            await expect(
                validatePublicMediaUrl("https://media.example/video.mp4"),
            ).resolves.toMatchObject({ ok: false });
        },
    );

    test("does not inherit MCP private URL bypass", async () => {
        process.env.MCP_ALLOW_PRIVATE_URLS = "true";

        await expect(
            validatePublicMediaUrl("http://localhost:3000/video.mp4"),
        ).resolves.toMatchObject({ ok: false });
    });

    test("rejects hostnames when DNS lookup times out", async () => {
        jest.useFakeTimers();
        lookup.mockImplementationOnce(() => new Promise(() => {}));

        const result = validatePublicMediaUrl(
            "https://media.example/video.mp4",
        );
        await jest.advanceTimersByTimeAsync(3000);

        await expect(result).resolves.toMatchObject({ ok: false });
    });

    test("validates public redirects and returns the final URL", async () => {
        mockRequestSequence(httpsRequest, [
            {
                statusCode: 302,
                headers: { location: "https://cdn.example/final.mp4" },
            },
            { statusCode: 200 },
        ]);

        await expect(
            validatePublicMediaUrl("https://media.example/video.mp4", {
                validateRedirects: true,
            }),
        ).resolves.toEqual({
            ok: true,
            url: "https://cdn.example/final.mp4",
        });
        expect(httpsRequest).toHaveBeenCalledTimes(2);
        expect(httpsRequest.mock.calls[0][0]).toMatchObject({
            hostname: "media.example",
            method: "GET",
        });
    });

    test("rejects redirects to private hosts", async () => {
        mockRequestSequence(httpsRequest, [
            {
                statusCode: 302,
                headers: { location: "http://127.0.0.1/latest/meta-data" },
            },
        ]);

        await expect(
            validatePublicMediaUrl("https://media.example/video.mp4", {
                validateRedirects: true,
            }),
        ).resolves.toMatchObject({ ok: false });
        expect(httpsRequest).toHaveBeenCalledTimes(1);
        expect(httpRequest).not.toHaveBeenCalled();
    });

    test("redirect probes honor Node's all-address DNS callback contract for saved media URLs", async () => {
        mockRequestSequence(httpsRequest, [{ statusCode: 206 }]);
        const url = "https://storage.example/media/video.mp4?sig=signed-test";
        await expect(
            validatePublicMediaUrl(url, { validateRedirects: true }),
        ).resolves.toMatchObject({ ok: true, url });
        const options = httpsRequest.mock.calls[0][0];
        const callback = jest.fn();
        options.lookup("storage.example", { all: true }, callback);
        expect(callback).toHaveBeenCalledWith(null, [
            { address: "93.184.216.34", family: 4 },
        ]);
        callback.mockClear();
        options.lookup("storage.example", {}, callback);
        expect(callback).toHaveBeenCalledWith(null, "93.184.216.34", 4);
        expect(options.path).toBe("/media/video.mp4?sig=signed-test");
    });

    test("rejects redirect validation network failures", async () => {
        mockRequestSequence(httpsRequest, [
            { error: new Error("connection failed") },
        ]);

        await expect(
            validatePublicMediaUrl("https://media.example/video.mp4", {
                validateRedirects: true,
            }),
        ).resolves.toMatchObject({ ok: false });
    });

    test("probes a short link with a one-byte GET and preserves its signed query", async () => {
        const target =
            "https://storage.googleapis.com/bucket/video.mp4?X-Goog-Credential=a%2Fb&X-Goog-Signature=abc%2B123&x=1&x=2";
        mockRequestSequence(httpsRequest, [
            { statusCode: 301, headers: { location: target } },
            { statusCode: 206, headers: { "content-type": "video/mp4" } },
        ]);
        await expect(
            probePublicMediaUrl("https://short.example/example"),
        ).resolves.toEqual({ ok: true, url: target, contentType: "video/mp4" });
        const options = httpsRequest.mock.calls[1][0];
        expect(options.path).toBe(
            new URL(target).pathname + new URL(target).search,
        );
        expect(options.headers.Range).toBe("bytes=0-0");
        const callback = jest.fn();
        options.lookup("ignored.example", { all: true }, callback);
        expect(callback).toHaveBeenCalledWith(null, [
            { address: "93.184.216.34", family: 4 },
        ]);
    });

    test.each([
        "http://public.example/video.mp4",
        "https://127.0.0.1/a",
        "https://[::1]/a",
        "https://user:secret@cdn.example/a.mp4",
        "https://cdn.example:8443/a.mp4",
    ])("rejects unsafe redirect %s before connecting", async (location) => {
        mockRequestSequence(httpsRequest, [
            { statusCode: 302, headers: { location } },
        ]);
        expect(
            (await probePublicMediaUrl("https://short.example/example")).ok,
        ).toBe(false);
        expect(httpsRequest).toHaveBeenCalledTimes(1);
    });

    test("rejects a redirect whose DNS resolves to a private address", async () => {
        lookup
            .mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
            .mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);
        mockRequestSequence(httpsRequest, [
            {
                statusCode: 302,
                headers: { location: "https://metadata.example/a" },
            },
        ]);
        expect(
            (await probePublicMediaUrl("https://short.example/example")).ok,
        ).toBe(false);
        expect(httpsRequest).toHaveBeenCalledTimes(1);
    });

    test.each([
        [403, "video/mp4"],
        [200, "text/html"],
        [204, "video/mp4"],
        [304, "video/mp4"],
    ])(
        "rejects unavailable or non-media response %s %s",
        async (statusCode, type) => {
            mockRequestSequence(httpsRequest, [
                { statusCode, headers: { "content-type": type } },
            ]);
            expect(
                (await probePublicMediaUrl("https://cdn.example/a.mp4")).ok,
            ).toBe(false);
        },
    );

    test.each(["audio/mpeg", "application/octet-stream"])(
        "accepts media type %s",
        async (type) => {
            mockRequestSequence(httpsRequest, [
                { statusCode: 200, headers: { "content-type": type } },
            ]);
            expect(
                (await probePublicMediaUrl("https://cdn.example/a.mp3")).ok,
            ).toBe(true);
        },
    );

    test("bounds redirect loops", async () => {
        mockRequestSequence(
            httpsRequest,
            Array.from({ length: 8 }, () => ({
                statusCode: 302,
                headers: { location: "/loop" },
            })),
        );
        expect(
            (await probePublicMediaUrl("https://short.example/loop")).ok,
        ).toBe(false);
        expect(httpsRequest).toHaveBeenCalledTimes(6);
    });

    test("overall deadline aborts a server that never returns headers", async () => {
        jest.useFakeTimers();
        let aborted = false;
        httpsRequest.mockImplementation((options) => {
            const req = new EventEmitter();
            req.end = jest.fn();
            req.setTimeout = jest.fn();
            options.signal.addEventListener("abort", () => {
                aborted = true;
                req.emit("error", new Error("aborted"));
            });
            return req;
        });
        const result = probePublicMediaUrl("https://cdn.example/a.mp4");
        await jest.advanceTimersByTimeAsync(15000);
        expect((await result).ok).toBe(false);
        expect(aborted).toBe(true);
    });
});

describe("bounded file downloads", () => {
    const { fetchPublicFileBytes } = require("../publicMediaUrlValidation.js");
    beforeEach(() => {
        jest.clearAllMocks();
        lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    });
    function stream({
        statusCode = 200,
        headers = {},
        chunks = [Buffer.from("abc")],
    } = {}) {
        httpsRequest.mockImplementation((options, callback) => {
            const req = new EventEmitter();
            req.end = () => {
                const res = new EventEmitter();
                res.statusCode = statusCode;
                res.headers = headers;
                res.destroy = jest.fn();
                callback(res);
                for (const chunk of chunks) res.emit("data", chunk);
                res.emit("end");
            };
            return req;
        });
    }
    test("pins the validated DNS address without forwarding any authorization", async () => {
        stream();
        expect(await fetchPublicFileBytes("https://example.com/file")).toEqual(
            Buffer.from("abc"),
        );
        const options = httpsRequest.mock.calls[0][0];
        const callback = jest.fn();
        options.lookup("example.com", {}, callback);
        expect(callback).toHaveBeenCalledWith(null, "93.184.216.34", 4);
        expect(options.headers).toEqual({
            "User-Agent": "Concierge/4.1 (Google Drive file transfer)",
        });
        expect(options.signal).toBeDefined();
    });
    test("requires exact byte ranges and keeps signed queries opaque", async () => {
        const url = "https://example.com/a.mp4?sig=a%2Fb%2B";
        const options = { range: { start: 2, end: 5, size: 10 }, maxBytes: 3 };
        const headers = { "content-range": "bytes 2-4/10" };
        stream({ statusCode: 206, headers });
        expect(await fetchPublicFileBytes(url, options)).toEqual(
            Buffer.from("abc"),
        );
        const request = httpsRequest.mock.calls[0][0];
        expect(request.path).toBe("/a.mp4?sig=a%2Fb%2B");
        expect(request.headers.Range).toBe("bytes=2-4");
        for (const response of [
            { statusCode: 200 },
            { statusCode: 206, headers: { "content-range": "bytes 0-2/10" } },
            { statusCode: 206, headers, chunks: [Buffer.from("ab")] },
        ]) {
            stream(response);
            await expect(fetchPublicFileBytes(url, options)).rejects.toThrow(
                "file_range_unavailable",
            );
        }
    });
    test("refuses private addresses, HTTP, userinfo and every redirect", async () => {
        for (const url of [
            "https://127.0.0.1/file",
            "https://169.254.169.254/metadata",
            "https://[::1]/file",
            "http://example.com/file",
            "https://user:secret@example.com/file",
        ])
            await expect(fetchPublicFileBytes(url)).rejects.toThrow(
                "file_source_invalid",
            );
        expect(httpsRequest).not.toHaveBeenCalled();
        stream({
            statusCode: 302,
            headers: { location: "https://127.0.0.1/private" },
        });
        await expect(
            fetchPublicFileBytes("https://example.com/file"),
        ).rejects.toThrow("file_source_unavailable");
        expect(httpsRequest).toHaveBeenCalledTimes(1);
    });
    test("caps advertised and streamed bodies even without Content-Length", async () => {
        stream({ headers: { "content-length": "9" } });
        await expect(
            fetchPublicFileBytes("https://example.com/file", { maxBytes: 2 }),
        ).rejects.toThrow("file_source_too_large");
        stream({ chunks: [Buffer.from("ab"), Buffer.from("cd")] });
        await expect(
            fetchPublicFileBytes("https://example.com/file", { maxBytes: 3 }),
        ).rejects.toThrow("file_source_too_large");
    });
});
