/**
 * @jest-environment jsdom
 */

/* eslint-disable import/first */
import { ReadableStream } from "node:stream/web";

/* Web Streams APIs are available in Node 18+ but not exposed by jsdom */
global.ReadableStream = ReadableStream;
global.Response = class Response {
    constructor(body) {
        this._body = body;
    }
    get body() {
        return this._body;
    }
};

import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
    mergeStreamCache,
    useStreamingMessages,
} from "../useStreamingMessages";

jest.mock("react-toastify", () => ({
    toast: { error: jest.fn() },
}));

jest.mock("../../utils/clientSideTools", () => ({
    CLIENT_SIDE_TOOLS: [],
}));

// Run requestAnimationFrame synchronously so processQueue flushes inline
const origRAF = global.requestAnimationFrame;
const origCancelRAF = global.cancelAnimationFrame;
beforeEach(() => {
    global.requestAnimationFrame = (cb) => {
        cb();
        return 0;
    };
    global.cancelAnimationFrame = jest.fn();
});
afterEach(() => {
    global.requestAnimationFrame = origRAF;
    global.cancelAnimationFrame = origCancelRAF;
});

/**
 * Creates a controllable SSE stream that can be fed events from tests.
 */
function createMockSSEStream() {
    let controller;
    const stream = new ReadableStream({
        start(c) {
            controller = c;
        },
    });
    const encoder = new TextEncoder();
    return {
        response: new Response(stream),
        pushEvent(event, data) {
            controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ event, data })}\n\n`),
            );
        },
        close() {
            controller.close();
        },
        error(error = new Error("stream failed")) {
            controller.error(error);
        },
    };
}

/**
 * Flush microtasks / pending promises so the reader loop can advance.
 */
const flush = () => act(() => new Promise((r) => setTimeout(r, 10)));

describe("useStreamingMessages – endStream cache write", () => {
    let queryClient;

    const wrapper = ({ children }) => (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );

    beforeEach(() => {
        queryClient = new QueryClient({
            defaultOptions: {
                queries: { retry: false },
                mutations: { retry: false },
            },
        });
        jest.clearAllMocks();
    });

    afterEach(() => {
        queryClient.clear();
    });

    /**
     * Helper: render the hook for a given chatId.
     * The chat object matches the minimal shape the hook expects.
     */
    const renderStreamHook = (chatId, options = {}) => {
        const chat = { _id: chatId, messages: [], isChatLoading: true };
        return renderHook(
            () =>
                useStreamingMessages({
                    chat,
                    currentEntityId: options.currentEntityId,
                    updateChatHook: { mutateAsync: jest.fn() },
                    onClientSideToolHeartbeat:
                        options.onClientSideToolHeartbeat ||
                        jest.fn().mockResolvedValue(true),
                    onClientSideToolCall:
                        options.onClientSideToolCall || jest.fn(),
                    onStreamComplete: options.onStreamComplete || jest.fn(),
                    onStreamDetached: options.onStreamDetached || jest.fn(),
                }),
            { wrapper },
        );
    };

    const getAssistantPayload = (onStreamComplete) =>
        onStreamComplete.mock.calls
            .at(-1)?.[0]
            ?.assistantMessage?.payload?.map((item) => JSON.parse(item));

    // ---------------------------------------------------------------
    // 0. Optimistic send-time placeholder can start before the SSE reader exists
    // ---------------------------------------------------------------
    it("setIsStreaming starts a placeholder stream before the response reader attaches", async () => {
        const chatId = "chat_pending_stream";
        const { result } = renderStreamHook(chatId);

        act(() => {
            result.current.setIsStreaming(true);
        });

        await waitFor(() => {
            const streamState = queryClient.getQueryData(["stream", chatId]);
            expect(streamState).toMatchObject({
                chatId,
                isStreaming: true,
                isThinking: true,
            });
        });

        const streamState = queryClient.getQueryData(["stream", chatId]);
        expect(streamState.reader ?? null).toBeNull();
    });

    // ---------------------------------------------------------------
    // 1. Core behaviour: stream completion emits the final assistant payload
    // ---------------------------------------------------------------
    it("endStream emits AI response when stream completes", async () => {
        const chatId = "chat_write_test";
        queryClient.setQueryData(["inbox", false], { requests: [] });
        const onStreamComplete = jest.fn();

        // Pre-populate the chat cache with a user message
        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Hello" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        // Start the stream
        act(() => {
            result.current.setSubscriptionId(response);
        });

        // Push a data event and wait for processQueue to accumulate content
        pushEvent("data", { result: "Hello!" });
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.streamingContent).toBe("Hello!");
        });

        // Complete the stream → triggers endStream
        pushEvent("complete", {});
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });
        expect(queryClient.getQueryState(["inbox", false]).isInvalidated).toBe(
            true,
        );
        expect(onStreamComplete.mock.calls.at(-1)?.[0]).toMatchObject({
            chatId,
            payload: expect.any(Array),
            assistantMessage: expect.objectContaining({
                sender: "assistant",
            }),
        });
        expect(getAssistantPayload(onStreamComplete)).toEqual([
            {
                type: "text",
                text: "Hello!",
            },
            {
                type: "thinking",
                text: "",
                duration: 0,
            },
        ]);
        const cachedChat = queryClient.getQueryData(["chat", chatId]);
        expect(cachedChat.messages.at(-1)).toMatchObject({
            sender: "assistant",
            _clientId: expect.stringMatching(/^stream-end:/),
        });
    });

    it("reports a failed stream as an error and retains the executing colleague", async () => {
        const chatId = "wisp-error";
        const onStreamComplete = jest.fn();
        const { result } = renderStreamHook(chatId, {
            onStreamComplete,
            currentEntityId: "colleague-a",
        });
        const { response, pushEvent } = createMockSSEStream();
        act(() => result.current.setIsStreaming(true));
        expect(queryClient.getQueryData(["stream", chatId]).entityId).toBe(
            "colleague-a",
        );
        act(() => result.current.setSubscriptionId(response));
        pushEvent("data", { result: "Partial reply" });
        await waitFor(() =>
            expect(
                queryClient.getQueryData(["stream", chatId]).streamingContent,
            ).toBe("Partial reply"),
        );
        pushEvent("error", { error: "Synthetic failure" });
        await waitFor(() => expect(onStreamComplete).toHaveBeenCalled());
        expect(onStreamComplete.mock.calls[0][0]).toMatchObject({
            outcome: "error",
            assistantMessage: { entityId: "colleague-a" },
        });
    });

    it("endStream finishes when animation frames are paused", async () => {
        const chatId = "chat_hidden_tab";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Hello" }],
            isChatLoading: true,
        });

        global.requestAnimationFrame = jest.fn(() => 1);
        global.cancelAnimationFrame = jest.fn();

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("data", { result: "Background-safe" });
        pushEvent("complete", {});
        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalledWith(
                expect.objectContaining({
                    chatId,
                    assistantMessage: expect.objectContaining({
                        sender: "assistant",
                    }),
                }),
            );
        });
        expect(getAssistantPayload(onStreamComplete)).toEqual([
            {
                type: "text",
                text: "Background-safe",
            },
            {
                type: "thinking",
                text: "",
                duration: 0,
            },
        ]);
    });

    // ---------------------------------------------------------------
    // 2. AI response is available even before any cache reconciliation
    // ---------------------------------------------------------------
    it("endStream preserves AI response even without refetch", async () => {
        const chatId = "chat_no_refetch";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Hi" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("data", { result: "World" });
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.streamingContent).toBe("World");
        });

        pushEvent("complete", {});
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });
        expect(getAssistantPayload(onStreamComplete)).toEqual([
            {
                type: "text",
                text: "World",
            },
            {
                type: "thinking",
                text: "",
                duration: 0,
            },
        ]);
        expect(
            onStreamComplete.mock.calls.at(-1)?.[0]?.assistantMessage?.sender,
        ).toBe("assistant");
    });

    // ---------------------------------------------------------------
    // 3. No empty message appended when streaming content is empty
    // ---------------------------------------------------------------
    it("endStream skips write when no streaming content", async () => {
        const chatId = "chat_empty_content";
        const onStreamComplete = jest.fn();

        const originalMessages = [
            { _id: "m1", sender: "user", payload: "Test" },
        ];
        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: originalMessages,
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        // Complete without pushing any data events
        pushEvent("complete", {});
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            // Stream finished — either removed entirely or re-created empty
            expect(!s?.isStreaming).toBe(true);
        });

        // Messages should be unchanged – no empty AI message added
        const chat = queryClient.getQueryData(["chat", chatId]);
        expect(chat.messages).toHaveLength(1);
        expect(chat.messages).toEqual(originalMessages);
        expect(onStreamComplete.mock.calls.at(-1)?.[0]?.assistantMessage).toBe(
            null,
        );
    });

    // ---------------------------------------------------------------
    // 5. Text/tool events remain interleaved in the emitted payload
    // ---------------------------------------------------------------
    it("endStream preserves interleaved stream chunks and tool events", async () => {
        const chatId = "chat_interleaved";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Go" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("data", { result: "Stream chunk 1" });
        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "start",
                    callId: "tool-1",
                    icon: "🛠️",
                    userMessage: "Tool call 1",
                },
            }),
        });
        pushEvent("data", { result: "Stream chunk 2" });
        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "start",
                    callId: "tool-2",
                    icon: "🛠️",
                    userMessage: "Tool call 2",
                },
            }),
        });
        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "start",
                    callId: "tool-3",
                    icon: "🛠️",
                    userMessage: "Tool call 3",
                },
            }),
        });
        pushEvent("data", { result: "Stream chunk 3" });
        pushEvent("complete", {});

        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });

        const payload = getAssistantPayload(onStreamComplete);
        expect(payload).toEqual([
            { type: "text", text: "Stream chunk 1" },
            {
                type: "tool_event",
                callId: "tool-1",
                icon: "🛠️",
                userMessage: "Tool call 1",
                status: "thinking",
                error: null,
                presentation: "default",
            },
            { type: "text", text: "Stream chunk 2" },
            {
                type: "tool_event",
                callId: "tool-2",
                icon: "🛠️",
                userMessage: "Tool call 2",
                status: "thinking",
                error: null,
                presentation: "default",
            },
            {
                type: "tool_event",
                callId: "tool-3",
                icon: "🛠️",
                userMessage: "Tool call 3",
                status: "thinking",
                error: null,
                presentation: "default",
            },
            { type: "text", text: "Stream chunk 3" },
            { type: "thinking", text: "", duration: 0 },
        ]);
    });

    it("keeps live media receipts during streaming and in the completed chat cache", async () => {
        const chatId = "chat_media";
        const onStreamComplete = jest.fn();
        const receipt = {
            taskId: "a".repeat(24),
            type: "image",
            model: "model",
            name: "Model",
        };
        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [],
            isChatLoading: true,
        });
        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });
        act(() => result.current.setSubscriptionId(response));
        for (const toolMessage of [
            { type: "start", callId: "media-1", userMessage: "Creating" },
            {
                type: "finish",
                callId: "media-1",
                success: true,
                mediaTask: { ...receipt, url: "secret" },
            },
        ])
            pushEvent("info", { info: JSON.stringify({ toolMessage }) });
        await waitFor(() => {
            const items =
                queryClient.getQueryData(["stream", chatId])
                    ?.inlinePayloadItems || [];
            expect(
                items.map(JSON.parse).find((item) => item.callId === "media-1")
                    ?.mediaTask,
            ).toEqual(receipt);
        });
        pushEvent("data", { result: "Your images are on their way." });
        pushEvent("complete", {});
        await waitFor(() => expect(onStreamComplete).toHaveBeenCalled());
        expect(
            getAssistantPayload(onStreamComplete).find(
                (item) => item.callId === "media-1",
            ).mediaTask,
        ).toEqual(receipt);
    });

    it("preserves inline user presentation from streamed tool messages", async () => {
        const chatId = "chat_inline_user";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Focus on AI" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "start",
                    callId: "inject-1",
                    icon: "💬",
                    userMessage: "Focus on AI please",
                    presentation: "inline_user",
                },
            }),
        });
        pushEvent("data", { result: "Acknowledged." });
        pushEvent("complete", {});

        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });

        const payload = getAssistantPayload(onStreamComplete);
        expect(payload[0]).toEqual({
            type: "tool_event",
            callId: "inject-1",
            icon: "💬",
            userMessage: "Focus on AI please",
            status: "thinking",
            error: null,
            presentation: "inline_user",
        });
        expect(payload[1]).toEqual({
            type: "text",
            text: "Acknowledged.",
        });
        expect(payload[2]).toEqual({
            type: "thinking",
            text: "",
            duration: 0,
        });
    });

    it("uses echoed toolMessage events as the source of truth for client-side tool rows", async () => {
        const chatId = "chat_client_tool_echo";
        const onStreamComplete = jest.fn();
        const onClientSideToolCall = jest.fn(() => Promise.resolve());

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Navigate" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, {
            onStreamComplete,
            onClientSideToolCall,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-1",
                toolCallbackName: "Navigate",
                toolCallbackMessage: "Opening chat",
            }),
        });

        await waitFor(() => {
            expect(onClientSideToolCall).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-1",
                    toolCallbackName: "Navigate",
                }),
            );
        });

        const preEchoState = queryClient.getQueryData(["stream", chatId]);
        expect(preEchoState?.inlinePayloadItems || []).toEqual([]);

        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "start",
                    callId: "srv-1",
                    icon: "🧭",
                    userMessage: "Opening chat",
                },
            }),
        });

        await waitFor(() => {
            const state = queryClient.getQueryData(["stream", chatId]);
            expect(state?.inlinePayloadItems).toHaveLength(1);
        });
        expect(
            JSON.parse(
                queryClient.getQueryData(["stream", chatId])
                    .inlinePayloadItems[0],
            ),
        ).toEqual({
            type: "tool_event",
            callId: "srv-1",
            icon: "🧭",
            userMessage: "Opening chat",
            status: "thinking",
            error: null,
            presentation: "default",
        });

        pushEvent("complete", {});

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });

        expect(getAssistantPayload(onStreamComplete)).toEqual([
            {
                type: "tool_event",
                callId: "srv-1",
                icon: "🧭",
                userMessage: "Opening chat",
                status: "thinking",
                error: null,
                presentation: "default",
            },
            {
                type: "thinking",
                text: "",
                duration: 0,
            },
        ]);
    });

    it("acks client-side tool markers immediately from the stream reader", async () => {
        const chatId = "chat_client_tool_heartbeat";
        const onClientSideToolCall = jest.fn(() => Promise.resolve());
        const onClientSideToolHeartbeat = jest.fn(() => Promise.resolve(true));

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Navigate" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, {
            onClientSideToolCall,
            onClientSideToolHeartbeat,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-heartbeat",
                toolCallbackName: "Navigate",
            }),
        });

        await waitFor(() => {
            expect(onClientSideToolHeartbeat).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-heartbeat",
                    toolCallbackName: "Navigate",
                }),
            );
        });
        await waitFor(() => {
            expect(onClientSideToolCall).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-heartbeat",
                    toolCallbackName: "Navigate",
                }),
            );
        });
    });

    it.each([false, true])(
        "requires the owning server acknowledgement before execution (accepted: %s)",
        async (accepted) => {
            const chatId = `chat-ack-${accepted}`;
            let acknowledge;
            const ack = new Promise((resolve) => {
                acknowledge = resolve;
            });
            const onClientSideToolCall = jest.fn();
            const onClientSideToolHeartbeat = jest.fn(() => ack);
            const { response, pushEvent } = createMockSSEStream();
            const { result } = renderStreamHook(chatId, {
                onClientSideToolCall,
                onClientSideToolHeartbeat,
            });
            act(() => {
                result.current.setSubscriptionId(response);
            });
            pushEvent("info", {
                info: JSON.stringify({
                    clientSideTool: true,
                    toolCallbackId: "ack-required",
                    toolCallbackName: "Edit",
                }),
            });
            await waitFor(() =>
                expect(onClientSideToolHeartbeat).toHaveBeenCalledTimes(1),
            );
            expect(onClientSideToolCall).not.toHaveBeenCalled();
            await act(async () => {
                acknowledge(accepted);
            });
            expect(onClientSideToolCall).toHaveBeenCalledTimes(
                accepted ? 1 : 0,
            );
            expect(
                onClientSideToolHeartbeat.mock.calls[0][0].executionId,
            ).toBeTruthy();
        },
    );

    it("reuses its execution ID and dispatches once after a transient claim failure", async () => {
        const heartbeat = jest
            .fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValue(true);
        const call = jest.fn();
        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook("chat-retry-claim", {
            onClientSideToolCall: call,
            onClientSideToolHeartbeat: heartbeat,
        });
        act(() => result.current.setSubscriptionId(response));
        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "retry-claim",
                toolCallbackName: "Edit",
            }),
        });
        await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
        expect(heartbeat).toHaveBeenCalledTimes(2);
        expect(heartbeat.mock.calls[1][0].executionId).toBe(
            heartbeat.mock.calls[0][0].executionId,
        );
    });

    it("keeps heartbeating while a client-side tool remains in progress", async () => {
        jest.useFakeTimers();
        try {
            const chatId = "chat_client_tool_long_running";
            let finishTool;
            const onClientSideToolCall = jest.fn(
                () =>
                    new Promise((resolve) => {
                        finishTool = resolve;
                    }),
            );
            const onClientSideToolHeartbeat = jest.fn(() =>
                Promise.resolve(true),
            );

            queryClient.setQueryData(["chat", chatId], {
                _id: chatId,
                messages: [{ _id: "m1", sender: "user", payload: "Inspect" }],
                isChatLoading: true,
            });

            const { response, pushEvent } = createMockSSEStream();
            const { result } = renderStreamHook(chatId, {
                onClientSideToolCall,
                onClientSideToolHeartbeat,
            });

            act(() => {
                result.current.setSubscriptionId(response);
            });
            pushEvent("info", {
                info: JSON.stringify({
                    clientSideTool: true,
                    toolCallbackId: "cb-long-running",
                    toolCallbackName: "InspectCanvas",
                }),
            });

            await act(async () => {
                await jest.advanceTimersByTimeAsync(20);
            });
            expect(onClientSideToolCall).toHaveBeenCalledTimes(1);
            expect(onClientSideToolHeartbeat).toHaveBeenCalledTimes(1);

            await act(async () => {
                await jest.advanceTimersByTimeAsync(10_000);
            });

            expect(onClientSideToolHeartbeat).toHaveBeenCalledTimes(3);

            finishTool();
            await act(async () => {
                await Promise.resolve();
                await jest.advanceTimersByTimeAsync(10_000);
            });
            expect(onClientSideToolHeartbeat).toHaveBeenCalledTimes(3);
        } finally {
            jest.useRealTimers();
        }
    });

    it("dispatches client tools while rendering is paused, without replaying them when paint resumes", async () => {
        jest.useFakeTimers();
        global.requestAnimationFrame = jest.fn(() => 1);
        const chatId = "chat_paused_paint_tool";
        const onClientSideToolCall = jest.fn(async () => {});
        const onClientSideToolHeartbeat = jest.fn(async () => true);
        try {
            queryClient.setQueryData(["chat", chatId], {
                _id: chatId,
                messages: [],
            });
            const { response, pushEvent } = createMockSSEStream();
            const { result } = renderStreamHook(chatId, {
                onClientSideToolCall,
                onClientSideToolHeartbeat,
            });
            act(() => result.current.setSubscriptionId(response));
            for (let index = 0; index < 100; index++) {
                pushEvent("data", { result: JSON.stringify("text ") });
            }
            const info = {
                clientSideTool: true,
                toolCallbackId: "cb-paused",
                toolCallbackName: "LoadSkill",
            };
            pushEvent("info", { info: JSON.stringify(info) });
            pushEvent("info", { info: JSON.stringify(info) });
            // Drain network microtasks without allowing a paint or a timer.
            await act(async () => {
                for (let index = 0; index < 120; index++)
                    await Promise.resolve();
            });
            expect(onClientSideToolCall).toHaveBeenCalledTimes(1);
            expect(onClientSideToolHeartbeat).toHaveBeenCalledTimes(1);
            await act(async () => {
                await jest.advanceTimersByTimeAsync(5_000);
            });
            expect(onClientSideToolCall).toHaveBeenCalledTimes(1);
            await act(async () => {
                await result.current.stopStreaming();
            });
        } finally {
            jest.useRealTimers();
        }
    });

    it("heartbeats with the Cortex subscription id, not unknown", async () => {
        const chatId = "chat_client_tool_request_id";
        const onClientSideToolHeartbeat = jest.fn(() => Promise.resolve(true));

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Inspect" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, {
            onClientSideToolHeartbeat,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });
        pushEvent("subscriptionId", { subscriptionId: "sub-cortex-1" });
        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-request-id",
                toolCallbackName: "GetAppletState",
            }),
        });

        await waitFor(() => {
            expect(onClientSideToolHeartbeat).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-request-id",
                    requestId: "sub-cortex-1",
                }),
            );
        });
    });

    it("retries a client-side tool once the handler mounts", async () => {
        const chatId = "chat_client_tool_pending_handler";
        const lateHandler = jest.fn(() => Promise.resolve());

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Open" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result, unmount } = renderHook(
            ({ onClientSideToolCall }) =>
                useStreamingMessages({
                    chat: {
                        _id: chatId,
                        messages: [],
                        isChatLoading: true,
                    },
                    updateChatHook: { mutateAsync: jest.fn() },
                    onClientSideToolHeartbeat: jest
                        .fn()
                        .mockResolvedValue(true),
                    onClientSideToolCall,
                    onStreamComplete: jest.fn(),
                    onStreamDetached: jest.fn(),
                }),
            {
                wrapper,
                initialProps: { onClientSideToolCall: undefined },
            },
        );

        act(() => {
            result.current.setSubscriptionId(response);
        });
        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-pending",
                toolCallbackName: "OpenCanvasFile",
            }),
        });

        await act(async () => {
            await Promise.resolve();
        });
        expect(lateHandler).not.toHaveBeenCalled();

        unmount();
        renderHook(
            () =>
                useStreamingMessages({
                    chat: {
                        _id: chatId,
                        messages: [],
                        isChatLoading: true,
                    },
                    updateChatHook: { mutateAsync: jest.fn() },
                    onClientSideToolHeartbeat: jest
                        .fn()
                        .mockResolvedValue(true),
                    onClientSideToolCall: lateHandler,
                    onStreamComplete: jest.fn(),
                    onStreamDetached: jest.fn(),
                }),
            { wrapper },
        );

        await waitFor(() => {
            expect(lateHandler).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-pending",
                    toolCallbackName: "OpenCanvasFile",
                }),
            );
        });
    });

    it("keeps reading a chat stream after the originating hook unmounts", async () => {
        const chatId = "chat_background_unmount";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Build" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result, unmount } = renderStreamHook(chatId, {
            onStreamComplete,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });
        unmount();

        pushEvent("data", { result: "background" });
        await waitFor(() => {
            const state = queryClient.getQueryData(["stream", chatId]);
            expect(state?.streamingContent).toBe("background");
        });

        pushEvent("complete", {});
        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalledWith(
                expect.objectContaining({ chatId }),
            );
        });
    });

    it("uses the latest mounted callbacks for a stream session after remount", async () => {
        const chatId = "chat_background_remount_callbacks";
        const staleToolHandler = jest.fn(() => Promise.resolve());
        const currentToolHandler = jest.fn(() => Promise.resolve());

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Tool" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result, unmount } = renderStreamHook(chatId, {
            onClientSideToolCall: staleToolHandler,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });
        unmount();
        renderStreamHook(chatId, {
            onClientSideToolCall: currentToolHandler,
        });

        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-remount",
                toolCallbackName: "OpenCanvasFile",
            }),
        });

        await waitFor(() => {
            expect(currentToolHandler).toHaveBeenCalledWith(
                expect.objectContaining({
                    toolCallbackId: "cb-remount",
                    toolCallbackName: "OpenCanvasFile",
                }),
            );
        });
        expect(staleToolHandler).not.toHaveBeenCalled();
    });

    it("keeps each reader bound to its original chat when the same hook rerenders for another chat", async () => {
        const chatA = "chat_same_hook_a";
        const chatB = "chat_same_hook_b";

        queryClient.setQueryData(["chat", chatA], {
            _id: chatA,
            messages: [{ _id: "m1", sender: "user", payload: "A" }],
            isChatLoading: true,
        });
        queryClient.setQueryData(["chat", chatB], {
            _id: chatB,
            messages: [{ _id: "m2", sender: "user", payload: "B" }],
            isChatLoading: false,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result, rerender } = renderHook(
            ({ activeChatId }) =>
                useStreamingMessages({
                    chat: {
                        _id: activeChatId,
                        messages: [],
                        isChatLoading: true,
                    },
                    updateChatHook: { mutateAsync: jest.fn() },
                    onClientSideToolHeartbeat: jest
                        .fn()
                        .mockResolvedValue(true),
                    onClientSideToolCall: jest.fn(),
                    onStreamComplete: jest.fn(),
                    onStreamDetached: jest.fn(),
                }),
            {
                wrapper,
                initialProps: { activeChatId: chatA },
            },
        );

        act(() => {
            result.current.setSubscriptionId(response);
        });
        rerender({ activeChatId: chatB });

        pushEvent("data", { result: "still A" });
        await waitFor(() => {
            const state = queryClient.getQueryData(["stream", chatA]);
            expect(state?.streamingContent).toBe("still A");
        });
        expect(
            queryClient.getQueryData(["stream", chatB])?.streamingContent,
        ).toBeUndefined();
    });

    it("streams multiple chats concurrently with independent cache state", async () => {
        const chatA = "chat_concurrent_a";
        const chatB = "chat_concurrent_b";

        queryClient.setQueryData(["chat", chatA], {
            _id: chatA,
            messages: [{ _id: "m1", sender: "user", payload: "A" }],
            isChatLoading: true,
        });
        queryClient.setQueryData(["chat", chatB], {
            _id: chatB,
            messages: [{ _id: "m2", sender: "user", payload: "B" }],
            isChatLoading: true,
        });

        const streamA = createMockSSEStream();
        const streamB = createMockSSEStream();
        const { result: resultA } = renderStreamHook(chatA);
        const { result: resultB } = renderStreamHook(chatB);

        act(() => {
            resultA.current.setSubscriptionId(streamA.response);
            resultB.current.setSubscriptionId(streamB.response);
        });

        streamA.pushEvent("data", { result: "alpha" });
        streamB.pushEvent("data", { result: "beta" });

        await waitFor(() => {
            expect(
                queryClient.getQueryData(["stream", chatA])?.streamingContent,
            ).toBe("alpha");
        });
        await waitFor(() => {
            expect(
                queryClient.getQueryData(["stream", chatB])?.streamingContent,
            ).toBe("beta");
        });
    });

    it("waits for echoed finish toolMessage before completing a client-side tool row", async () => {
        const chatId = "chat_client_tool_finish";
        const onStreamComplete = jest.fn();
        const onClientSideToolCall = jest.fn(() => Promise.resolve());

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Navigate" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, {
            onStreamComplete,
            onClientSideToolCall,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("info", {
            info: JSON.stringify({
                clientSideTool: true,
                toolCallbackId: "cb-2",
                toolCallbackName: "Navigate",
                toolMessage: {
                    type: "start",
                    callId: "srv-2",
                    icon: "🧭",
                    userMessage: "Opening chat",
                },
            }),
        });

        await waitFor(() => {
            const state = queryClient.getQueryData(["stream", chatId]);
            expect(JSON.parse(state.inlinePayloadItems[0])).toMatchObject({
                callId: "srv-2",
                status: "thinking",
            });
        });

        await flush();

        const midStreamState = queryClient.getQueryData(["stream", chatId]);
        expect(JSON.parse(midStreamState.inlinePayloadItems[0])).toMatchObject({
            callId: "srv-2",
            status: "thinking",
        });

        pushEvent("info", {
            info: JSON.stringify({
                toolMessage: {
                    type: "finish",
                    callId: "srv-2",
                    icon: "🧭",
                    userMessage: "Opening chat",
                    success: true,
                },
            }),
        });

        await waitFor(() => {
            const state = queryClient.getQueryData(["stream", chatId]);
            expect(JSON.parse(state.inlinePayloadItems[0])).toMatchObject({
                type: "tool_event",
                callId: "srv-2",
                icon: "🧭",
                userMessage: "Opening chat",
                status: "completed",
                presentation: "default",
            });
        });

        pushEvent("complete", {});

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });

        expect(getAssistantPayload(onStreamComplete)).toEqual([
            expect.objectContaining({
                type: "tool_event",
                callId: "srv-2",
                icon: "🧭",
                userMessage: "Opening chat",
                status: "completed",
                presentation: "default",
            }),
            {
                type: "thinking",
                text: "",
                duration: 0,
            },
        ]);
    });

    // ---------------------------------------------------------------
    // 6. Ephemeral content is preserved in the emitted assistant message
    // ---------------------------------------------------------------
    it("endStream writes ephemeral content", async () => {
        const chatId = "chat_ephemeral";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Think" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, { onStreamComplete });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        // Push a regular data event so streamingContent is non-empty
        pushEvent("data", { result: "result" });
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.streamingContent).toBe("result");
        });

        pushEvent("info", {
            info: JSON.stringify({ ephemeral: true }),
        });
        pushEvent("data", { result: "thinking..." });

        pushEvent("complete", {});
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });
        const payload = getAssistantPayload(onStreamComplete);
        expect(
            onStreamComplete.mock.calls.at(-1)?.[0]?.assistantMessage?.sender,
        ).toBe("assistant");
        expect(Array.isArray(payload)).toBe(true);
        expect(payload[0]).toMatchObject({
            type: "text",
            text: "result",
        });
        expect(payload[1]).toMatchObject({
            type: "thinking",
            text: "thinking...",
        });
    });

    // ---------------------------------------------------------------
    // 7. STREAM_KEY is cleared after endStream
    // ---------------------------------------------------------------
    it("endStream clears STREAM_KEY", async () => {
        const chatId = "chat_clear_stream";

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result } = renderStreamHook(chatId);

        act(() => {
            result.current.setSubscriptionId(response);
        });

        // Verify stream key exists while streaming
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.isStreaming).toBe(true);
        });

        pushEvent("data", { result: "x" });
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.streamingContent).toBe("x");
        });

        pushEvent("complete", {});
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(!s?.isStreaming).toBe(true);
        });
    });

    it("falls back to detached waiting mode without a toast on stream transport loss", async () => {
        const chatId = "chat_detached_stream";
        const onStreamComplete = jest.fn();
        const onStreamDetached = jest.fn();
        const { toast } = require("react-toastify");

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Hello" }],
            isChatLoading: true,
        });
        queryClient.setQueryData(["chatSending", chatId], Date.now());

        const { response, pushEvent, error } = createMockSSEStream();
        const { result } = renderStreamHook(chatId, {
            onStreamComplete,
            onStreamDetached,
        });

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("data", { result: "partial" });
        await waitFor(() => {
            const s = queryClient.getQueryData(["stream", chatId]);
            expect(s?.streamingContent).toBe("partial");
        });

        error(new Error("socket closed"));

        await waitFor(() => {
            expect(onStreamDetached).toHaveBeenCalledWith({
                chatId,
            });
        });

        expect(onStreamComplete).not.toHaveBeenCalled();
        expect(toast.error).not.toHaveBeenCalled();
        expect(queryClient.getQueryData(["stream", chatId])).toBeUndefined();
        expect(queryClient.getQueryData(["chatSending", chatId])).toBeNull();
    });

    it("finalizes streamed content when isChatLoading becomes false instead of discarding it", async () => {
        const chatId = "chat_loading_false_finalize";
        const onStreamComplete = jest.fn();

        queryClient.setQueryData(["chat", chatId], {
            _id: chatId,
            messages: [{ _id: "m1", sender: "user", payload: "Hello" }],
            isChatLoading: true,
        });

        const { response, pushEvent } = createMockSSEStream();
        const { result, rerender } = renderHook(
            ({ isChatLoading }) =>
                useStreamingMessages({
                    chat: {
                        _id: chatId,
                        messages: [],
                        isChatLoading,
                    },
                    updateChatHook: { mutateAsync: jest.fn() },
                    onClientSideToolHeartbeat: jest
                        .fn()
                        .mockResolvedValue(true),
                    onClientSideToolCall: jest.fn(),
                    onStreamComplete,
                    onStreamDetached: jest.fn(),
                }),
            {
                wrapper,
                initialProps: { isChatLoading: true },
            },
        );

        act(() => {
            result.current.setSubscriptionId(response);
        });

        pushEvent("data", { result: "Keep me" });
        await waitFor(() => {
            expect(
                queryClient.getQueryData(["stream", chatId])?.streamingContent,
            ).toBe("Keep me");
        });

        rerender({ isChatLoading: false });

        await waitFor(() => {
            expect(onStreamComplete).toHaveBeenCalled();
        });
        const cachedChat = queryClient.getQueryData(["chat", chatId]);
        expect(cachedChat.messages.at(-1)).toMatchObject({
            sender: "assistant",
            _clientId: expect.stringMatching(/^stream-end:/),
        });
        expect(JSON.parse(cachedChat.messages.at(-1).payload[0])).toMatchObject(
            {
                type: "text",
                text: "Keep me",
            },
        );
    });
});

describe("mergeStreamCache", () => {
    it("keeps isStreaming false when applying partial updates to empty state", () => {
        expect(
            mergeStreamCache(undefined, { streamingContent: "hello" }),
        ).toMatchObject({
            streamingContent: "hello",
            isStreaming: false,
            reader: null,
        });
    });

    it("preserves an active stream when applying partial updates", () => {
        expect(
            mergeStreamCache(
                { isStreaming: true, reader: { id: 1 }, streamingContent: "" },
                { streamingContent: "hello" },
            ),
        ).toMatchObject({
            streamingContent: "hello",
            isStreaming: true,
            reader: { id: 1 },
        });
    });

    it("lets updates explicitly set isStreaming", () => {
        expect(
            mergeStreamCache({ isStreaming: true }, { isStreaming: false }),
        ).toMatchObject({ isStreaming: false });
    });
});
