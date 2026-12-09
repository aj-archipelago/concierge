import React from "react";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios from "../../../app/utils/axios-client";
import { useWindowPinnedChat } from "../useWindowPinnedChat";
import {
    clearWindowPinnedChatId,
    readWindowPinnedChatId,
    writeWindowPinnedChatId,
} from "../../utils/windowChatBinding";

jest.mock("../../../app/utils/axios-client", () => ({
    __esModule: true,
    default: {
        get: jest.fn(),
        post: jest.fn(),
        put: jest.fn(),
        delete: jest.fn(),
    },
}));

describe("useWindowPinnedChat", () => {
    let queryClient;

    const wrapper = ({ children }) => (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );

    beforeEach(() => {
        queryClient = new QueryClient({
            defaultOptions: {
                queries: {
                    retry: false,
                },
            },
        });
        window.sessionStorage.clear();
        jest.clearAllMocks();
    });

    it("pins the initial server active chat to sessionStorage and ignores later activeChatId changes from another window", async () => {
        const chatA = "507f1f77bcf86cd799439011";
        const chatB = "507f1f77bcf86cd799439022";

        axios.get.mockImplementation(async (url) => {
            if (url === "/api/chats/active") {
                return {
                    data: { activeChatId: chatA, recentChatIds: [chatA] },
                };
            }
            if (url.startsWith(`/api/chats/${chatA}`)) {
                return {
                    data: {
                        _id: chatA,
                        title: "Window 1 Chat",
                        messages: [],
                    },
                };
            }
            if (url.startsWith(`/api/chats/${chatB}`)) {
                return {
                    data: {
                        _id: chatB,
                        title: "Window 2 Chat",
                        messages: [],
                    },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { result } = renderHook(() => useWindowPinnedChat(), { wrapper });

        await waitFor(() => {
            expect(result.current.data?._id).toBe(chatA);
        });
        expect(result.current.chatId).toBe(chatA);
        expect(readWindowPinnedChatId()).toBe(chatA);

        // Simulate Window 2 switching the server's global activeChatId to chatB
        // and Window 1's userChatInfo cache updating on focus/invalidation.
        act(() => {
            queryClient.setQueryData(["userChatInfo"], {
                activeChatId: chatB,
                recentChatIds: [chatB, chatA],
            });
        });

        await act(async () => {
            await queryClient.invalidateQueries({
                queryKey: ["userChatInfo"],
            });
        });

        expect(result.current.chatId).toBe(chatA);
        expect(result.current.data?._id).toBe(chatA);
        expect(
            axios.get.mock.calls.some(([url]) =>
                String(url).startsWith(`/api/chats/${chatB}`),
            ),
        ).toBe(false);
    });

    it("uses an existing per-window sessionStorage pin without consulting /api/chats/active", async () => {
        const chatA = "507f1f77bcf86cd799439011";
        const chatB = "507f1f77bcf86cd799439022";

        writeWindowPinnedChatId(chatA);
        queryClient.setQueryData(["userChatInfo"], {
            activeChatId: chatB,
            recentChatIds: [chatB, chatA],
        });

        axios.get.mockImplementation(async (url) => {
            if (url.startsWith(`/api/chats/${chatA}`)) {
                return {
                    data: {
                        _id: chatA,
                        title: "Window 1 Pinned Chat",
                        messages: [],
                    },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { result } = renderHook(() => useWindowPinnedChat(), { wrapper });

        await waitFor(() => {
            expect(result.current.data?._id).toBe(chatA);
        });
        expect(result.current.chatId).toBe(chatA);
        expect(
            axios.get.mock.calls.some(([url]) => url === "/api/chats/active"),
        ).toBe(false);
    });

    it("unpins and falls back to the server active chat if the pinned chat was deleted", async () => {
        const deletedChatId = "507f1f77bcf86cd799439011";
        const fallbackChatId = "507f1f77bcf86cd799439022";

        writeWindowPinnedChatId(deletedChatId);

        axios.get.mockImplementation(async (url) => {
            if (url.startsWith(`/api/chats/${deletedChatId}`)) {
                return { data: null };
            }
            if (url === "/api/chats/active") {
                return {
                    data: {
                        activeChatId: fallbackChatId,
                        recentChatIds: [fallbackChatId],
                    },
                };
            }
            if (url.startsWith(`/api/chats/${fallbackChatId}`)) {
                return {
                    data: {
                        _id: fallbackChatId,
                        title: "Fallback Chat",
                        messages: [],
                    },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { result } = renderHook(() => useWindowPinnedChat(), { wrapper });

        await waitFor(() => {
            expect(result.current.data?._id).toBe(fallbackChatId);
        });
        expect(readWindowPinnedChatId()).toBe(fallbackChatId);
    });

    it("reacts to same-window pin clearing when the pinned chat is deleted locally", async () => {
        const chatA = "507f1f77bcf86cd799439011";
        const chatB = "507f1f77bcf86cd799439022";

        writeWindowPinnedChatId(chatA);
        queryClient.setQueryData(["userChatInfo"], {
            activeChatId: chatB,
            recentChatIds: [chatB],
        });

        axios.get.mockImplementation(async (url) => {
            if (url.startsWith(`/api/chats/${chatA}`)) {
                return {
                    data: { _id: chatA, title: "Chat A", messages: [] },
                };
            }
            if (url.startsWith(`/api/chats/${chatB}`)) {
                return {
                    data: { _id: chatB, title: "Chat B", messages: [] },
                };
            }
            if (url === "/api/chats/active") {
                return {
                    data: { activeChatId: chatB, recentChatIds: [chatB] },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { result } = renderHook(() => useWindowPinnedChat(), { wrapper });

        await waitFor(() => {
            expect(result.current.data?._id).toBe(chatA);
        });

        act(() => {
            clearWindowPinnedChatId(chatA);
        });

        await waitFor(() => {
            expect(result.current.data?._id).toBe(chatB);
        });
        expect(readWindowPinnedChatId()).toBe(chatB);
    });

    it("performs no queries when disabled", () => {
        const { result } = renderHook(
            () => useWindowPinnedChat({ enabled: false }),
            { wrapper },
        );

        expect(result.current.chatId).toBeNull();
        expect(axios.get).not.toHaveBeenCalled();
    });
});
