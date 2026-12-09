/** @jest-environment jsdom */
import { uploadTranscriptionFile } from "../transcriptionUpload";
import { uploadFileToMediaHelper } from "../fileUploadUtils";

jest.mock("../fileUploadUtils", () => ({ uploadFileToMediaHelper: jest.fn() }));
jest.mock("uuid", () => ({ v4: () => "unique-attempt" }));
const blobPath = "global/transcriptions/unique-attempt/تقرير.mp4";
const file = new File(["video"], "تقرير.mp4", { type: "video/mp4" });
const options = { contextId: "owner", serverUrl: "/media-helper" };
const uploaded = {
    url: "https://storage.test/video",
    size: file.size,
    blobPath,
};
const response = (data, status = 200) => ({
    ok: status === 200,
    status,
    json: async () => data,
});
const uploadError = Object.assign(new Error("Upload failed"), { status: 502 });
const originalFetch = global.fetch;
const originalTimeout = AbortSignal.timeout;
const originalAny = AbortSignal.any;

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    global.fetch = jest.fn();
    window.location.origin = "https://concierge.test";
    AbortSignal.timeout = () => new AbortController().signal;
    AbortSignal.any = (signals) => signals[0];
    uploadFileToMediaHelper.mockRejectedValue(uploadError);
});
afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
    AbortSignal.any = originalAny;
});

test("uses a normal upload response without recovery reads", async () => {
    uploadFileToMediaHelper.mockResolvedValue(uploaded);
    expect(await uploadTranscriptionFile(file, options)).toBe(uploaded);
    expect(fetch).not.toHaveBeenCalled();
});

test("recovers a completed upload after a lost response without uploading again", async () => {
    fetch
        .mockResolvedValueOnce(response({ items: [], truncated: false }))
        .mockResolvedValueOnce(
            response({ items: [[blobPath, file.size]], truncated: false }),
        )
        .mockResolvedValueOnce(response(uploaded));
    const onRecovery = jest.fn();
    const pending = uploadTranscriptionFile(file, { ...options, onRecovery });
    const result = pending.then((value) => value);
    await jest.advanceTimersByTimeAsync(3000);
    expect(await result).toEqual({ ...uploaded, displayFilename: file.name });
    expect(onRecovery).toHaveBeenCalledTimes(1);
    expect(uploadFileToMediaHelper).toHaveBeenCalledTimes(1);
    const list = fetch.mock.calls[0][0];
    expect(list.searchParams.get("contextId")).toBe("owner");
    expect(list.searchParams.get("subPath")).toBe(
        "transcriptions/unique-attempt",
    );
    expect(list.searchParams.get("fresh")).toBe("true");
    const lookup = fetch.mock.calls[2][0];
    expect(lookup.searchParams.get("blobPath")).toBe(blobPath);
    expect(lookup.searchParams.get("ensureBackup")).toBe("false");
});

test.each([
    { items: [[blobPath, file.size - 1]] },
    { items: [["global/another-attempt/report.mp4", file.size]] },
    {
        items: [
            [blobPath, file.size],
            [blobPath + "other", file.size],
        ],
    },
    { items: [[blobPath, file.size]], truncated: true },
    { items: [[blobPath + "/nested", file.size]] },
])(
    "does not certify incomplete or ambiguous storage results: %j",
    async (listing) => {
        fetch.mockResolvedValue(response(listing));
        const pending = uploadTranscriptionFile(file, options);
        const outcome = pending.catch((error) => error);
        await jest.advanceTimersByTimeAsync(125000);
        expect(await outcome).toBe(uploadError);
        expect(
            fetch.mock.calls.every(
                ([url]) => url.searchParams.get("listNames") === "true",
            ),
        ).toBe(true);
    },
);

test("checks the resolved object identity and byte count again", async () => {
    fetch.mockImplementation(async (url) =>
        url.searchParams.has("listNames")
            ? response({ items: [[blobPath, file.size]] })
            : response({ ...uploaded, size: 1 }),
    );
    const outcome = uploadTranscriptionFile(file, options).catch(
        (error) => error,
    );
    await jest.advanceTimersByTimeAsync(125000);
    expect(await outcome).toBe(uploadError);
});

test.each([401, 403, 413])("does not poll after HTTP %i", async (status) => {
    const denied = Object.assign(new Error("Denied"), { status });
    uploadFileToMediaHelper.mockRejectedValue(denied);
    await expect(uploadTranscriptionFile(file, options)).rejects.toBe(denied);
    expect(fetch).not.toHaveBeenCalled();
});

test("stops on a denied confirmation request", async () => {
    fetch.mockResolvedValue(response({}, 403));
    await expect(uploadTranscriptionFile(file, options)).rejects.toBe(
        uploadError,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
});

test("closing the upload stops recovery without another write", async () => {
    const controller = new AbortController();
    fetch.mockResolvedValue(response({ items: [] }));
    const pending = uploadTranscriptionFile(file, {
        ...options,
        signal: controller.signal,
    });
    const outcome = pending.catch((error) => error);
    await jest.advanceTimersByTimeAsync(1);
    controller.abort();
    expect(await outcome).toBeInstanceOf(Error);
    await jest.advanceTimersByTimeAsync(125000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(uploadFileToMediaHelper).toHaveBeenCalledTimes(1);
});

test("an already-canceled attempt never writes or polls", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
        uploadTranscriptionFile(file, {
            ...options,
            signal: controller.signal,
        }),
    ).rejects.toThrow();
    expect(uploadFileToMediaHelper).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
});
