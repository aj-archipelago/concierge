/** @jest-environment node */
import {
    sendGoogleChatMessage,
    googleChatErrorSummary,
} from "./google-chat-webhook.mjs";
const hook =
    "https://chat.googleapis.com/v1/spaces/test/messages?key=test&token=secret";
jest.mock("node:timers/promises", () => ({
    setTimeout: jest.fn().mockResolvedValue(),
}));
const originalFetch = global.fetch;
beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
});
afterEach(() => {
    global.fetch = originalFetch;
});
it("bounds delivery time and refuses redirects", async () => {
    expect(await sendGoogleChatMessage(hook, { text: "test" })).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining(
            "https://chat.googleapis.com/v1/spaces/test/messages?",
        ),
        expect.objectContaining({
            method: "POST",
            redirect: "error",
            signal: expect.any(AbortSignal),
        }),
    );
});
it("rejects non-Google URLs and incomplete credentials without sending", async () => {
    for (const value of [
        "https://chat.googleapis.com.evil.test/v1/spaces/a/messages?key=k&token=t",
        "http://chat.googleapis.com/v1/spaces/a/messages?key=k&token=t",
        "https://chat.googleapis.com/v1/spaces/a/messages",
        "invalid",
    ]) {
        await expect(
            sendGoogleChatMessage(value, { text: "test" }),
        ).rejects.toThrow();
    }
    expect(fetch).not.toHaveBeenCalled();
});
it.each([401, 403, 404, 408, 500, 502, 503, 504])(
    "does not treat HTTP %s as delivery or blindly retry",
    async (status) => {
        fetch.mockResolvedValue({ ok: false, status });
        await expect(
            sendGoogleChatMessage(hook, { cardsV2: [] }, "fallback"),
        ).rejects.toMatchObject({ status });
        expect(fetch).toHaveBeenCalledTimes(1);
    },
);
it("redacts credentials and response bodies from diagnostics", () => {
    expect(
        googleChatErrorSummary({
            message: hook,
            response: { data: hook },
            status: 400,
        }),
    ).toEqual({ name: "GoogleChatNotificationError", status: 400 });
});

it("retries a rate-limited request with the same body and deadline", async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 429 });
    await expect(
        sendGoogleChatMessage(hook, { text: "saved feedback" }),
    ).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    const [first, second] = fetch.mock.calls;
    expect(first[0]).toBe(hook);
    expect(second[0]).toBe(hook);
    expect(second[1].body).toBe(first[1].body);
    expect(second[1].signal).toBe(first[1].signal);
});
it("propagates a lost response without sending a second message", async () => {
    fetch.mockRejectedValueOnce(new TypeError("connection lost"));
    await expect(sendGoogleChatMessage(hook, { text: "test" })).rejects.toThrow(
        "connection lost",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
});
it("stops after three rate-limit rejections", async () => {
    fetch.mockResolvedValue({ ok: false, status: 429 });
    await expect(
        sendGoogleChatMessage(hook, { text: "test" }),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(3);
});
it("uses the configured webhook for both the card and its plain-text fallback", async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 400 });
    await sendGoogleChatMessage(hook, { cardsV2: [] }, "fallback");
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([hook, hook]);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
        text: "fallback",
    });
});
it("does not override a long Retry-After with an early retry", async () => {
    fetch.mockResolvedValue({
        ok: false,
        status: 429,
        headers: new Headers({ "Retry-After": "60" }),
    });
    await expect(
        sendGoogleChatMessage(hook, { text: "test" }),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
});
it("stops retrying once the delivery deadline expires", async () => {
    const signal = AbortSignal.abort();
    const timeout = jest.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
    try {
        fetch.mockRejectedValue(new Error("deadline"));
        await expect(
            sendGoogleChatMessage(hook, { text: "test" }),
        ).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
        timeout.mockRestore();
    }
});
it("does not resend an accepted message when response cleanup fails", async () => {
    fetch.mockResolvedValue({
        ok: true,
        body: { cancel: jest.fn().mockRejectedValue(new Error("closed")) },
    });
    await expect(sendGoogleChatMessage(hook, { text: "test" })).resolves.toBe(
        true,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
});
