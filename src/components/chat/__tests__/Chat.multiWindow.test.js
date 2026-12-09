import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import chatReducer from "../../../stores/chatSlice";
import Chat from "../Chat";
import ChatBox from "../ChatBox";
import axios from "../../../../app/utils/axios-client";
import { AuthContext, CurrentUserContext } from "../../../App";
import { LanguageContext } from "../../../contexts/LanguageProvider";
import {
    readWindowPinnedChatId,
    writeWindowPinnedChatId,
} from "../../../utils/windowChatBinding";

let mockParams = {};
let mockPathname = "/chat/507f1f77bcf86cd799439011";
const mockRouter = {
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
};

jest.mock("next/navigation", () => ({
    useParams: () => mockParams,
    useRouter: () => mockRouter,
    usePathname: () => mockPathname,
    useSearchParams: () => new URLSearchParams(),
}));

jest.mock("../../../../app/utils/axios-client", () => ({
    __esModule: true,
    default: {
        get: jest.fn(),
        post: jest.fn(),
        put: jest.fn(),
        delete: jest.fn(),
    },
}));

jest.mock("../../../i18n", () => ({
    __esModule: true,
    default: { language: "en", changeLanguage: jest.fn() },
}));

jest.mock("../../../App", () => {
    const React = require("react");
    return {
        AuthContext: React.createContext({}),
        CurrentUserContext: React.createContext(null),
    };
});

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key) => key,
        i18n: { language: "en", dir: () => "ltr" },
    }),
    initReactI18next: {
        type: "3rdParty",
        init: () => {},
    },
}));

jest.mock("../../../contexts/CurrentEntityContext", () => ({
    useCurrentEntityTarget: jest.fn(),
}));

jest.mock("../../../contexts/AppHeaderContext", () => ({
    AppHeaderPortal: ({ children }) => <>{children}</>,
    useAppHeader: () => null,
}));

jest.mock("../../../contexts/PageContextProvider", () => ({
    usePageContext: () => ({
        setPageContext: jest.fn(),
        clearPageContext: jest.fn(),
    }),
}));

jest.mock("../../../hooks/useMcpServers", () => ({
    useMcpServers: () => ({ mcpServers: {} }),
}));

jest.mock("../../../hooks/useEntities", () => ({
    useEntities: () => ({
        entities: [{ id: "entity-1", name: "Concierge", isDefault: true }],
        defaultEntityId: "entity-1",
        entitiesLoaded: true,
    }),
}));

jest.mock("../../../hooks/useChatEntitySelection", () => ({
    useChatEntitySelection: () => ({
        selectedEntityId: "entity-1",
        setSelectedEntityId: jest.fn(),
    }),
}));

jest.mock("../../../hooks/useChatAppletCanvas", () => ({
    __esModule: true,
    default: () => ({ isOpening: false, error: null, retry: jest.fn() }),
}));

jest.mock("../../colleagues/AssistantPicker", () => () => null);
jest.mock("../../teams/ChatTeamActivity", () => () => null);
jest.mock("../MobileTabBar", () => () => null);
jest.mock("../ActiveToolsList", () => () => null);
jest.mock("../ChatTopMenu", () => () => null);
jest.mock("@/components/share/ShareButton", () => () => null);
jest.mock("../canvas/TabContentLoader", () => ({
    TabContentLoader: ({ children }) => <>{children}</>,
}));

jest.mock("../Canvas", () => ({
    __esModule: true,
    default: ({ chatId }) => (
        <div data-testid="mock-canvas" data-chat-id={chatId || ""} />
    ),
}));

jest.mock("../ChatContent", () => ({
    __esModule: true,
    default: ({ chat, urlChatId }) => (
        <div
            data-testid="mock-chat-content"
            data-url-chat-id={urlChatId || ""}
            data-chat-id={chat?._id || ""}
            data-message-count={
                Array.isArray(chat?.messages)
                    ? String(chat.messages.length)
                    : ""
            }
        />
    ),
}));

jest.mock("../ChatActivity", () => ({
    ChatActivityProvider: ({ children }) => <>{children}</>,
    ChatEntityIcon: () => null,
}));

const CHAT_A = "507f1f77bcf86cd799439011";
const CHAT_B = "507f1f77bcf86cd799439022";

const makeUser = () => ({
    _id: "user-1",
    contextId: "ctx-1",
    personalEntityId: "entity-1",
    aiName: "Concierge",
    streamingEnabled: true,
});

function createHarness({
    chatBoxPosition = "closed",
    canvasOpen = false,
} = {}) {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    const store = configureStore({
        reducer: { chat: chatReducer },
        preloadedState: {
            chat: {
                chatBox: { width: 320, position: chatBoxPosition },
                canvasContent: canvasOpen
                    ? { type: "empty", title: "Canvas" }
                    : null,
                canvasTabs: canvasOpen
                    ? [
                          {
                              id: "tab-1",
                              title: "Canvas",
                              content: { type: "empty", title: "Canvas" },
                          },
                      ]
                    : [],
                activeTabId: canvasOpen ? "tab-1" : null,
                canvasVisible: canvasOpen,
                canvasWidth: 50,
                canvasByChatId: canvasOpen
                    ? {
                          [CHAT_A]: {
                              canvasContent: { type: "empty", title: "Canvas" },
                              canvasTabs: [
                                  {
                                      id: "tab-1",
                                      title: "Canvas",
                                      content: {
                                          type: "empty",
                                          title: "Canvas",
                                      },
                                  },
                              ],
                              activeTabId: "tab-1",
                              canvasVisible: true,
                          },
                      }
                    : {},
                activeCanvasChatId: null,
                messages: [],
                focusTrigger: 0,
                fileBrowserRefreshKey: 0,
            },
        },
    });
    const user = makeUser();
    const Wrapper = ({ children }) => (
        <QueryClientProvider client={queryClient}>
            <Provider store={store}>
                <AuthContext.Provider
                    value={{
                        user,
                        userState: {},
                        debouncedUpdateUserState: jest.fn(),
                    }}
                >
                    <CurrentUserContext.Provider value={user}>
                        <LanguageContext.Provider value={{ direction: "ltr" }}>
                            {children}
                        </LanguageContext.Provider>
                    </CurrentUserContext.Provider>
                </AuthContext.Provider>
            </Provider>
        </QueryClientProvider>
    );

    return { queryClient, store, Wrapper };
}

describe("Multi-window chat isolation", () => {
    beforeEach(() => {
        window.sessionStorage.clear();
        window.localStorage.clear();
        jest.clearAllMocks();
        mockParams = {};
        mockPathname = `/chat/${CHAT_A}`;
    });

    it("keeps /chat/[id] and Canvas bound to the URL chat even when another window changes userChatInfo.activeChatId", async () => {
        mockParams = { id: CHAT_A };
        mockPathname = `/chat/${CHAT_A}`;

        axios.get.mockImplementation(async (url) => {
            if (url.startsWith(`/api/chats/${CHAT_A}`)) {
                return {
                    data: {
                        _id: CHAT_A,
                        title: "Chat A",
                        messages: [{ _id: "m1", payload: "hi A" }],
                    },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });
        axios.put.mockResolvedValue({
            data: { activeChatId: CHAT_A, recentChatIds: [CHAT_A] },
        });

        const { queryClient, Wrapper } = createHarness({ canvasOpen: true });

        render(
            <Wrapper>
                <Chat chatIdOverride={CHAT_A} />
            </Wrapper>,
        );

        await waitFor(() => {
            expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
                "data-chat-id",
                CHAT_A,
            );
        });
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-url-chat-id",
            CHAT_A,
        );
        expect(screen.getByTestId("mock-canvas")).toHaveAttribute(
            "data-chat-id",
            CHAT_A,
        );
        expect(readWindowPinnedChatId()).toBe(CHAT_A);

        // Simulate Window 2 changing activeChatId to CHAT_B.
        act(() => {
            queryClient.setQueryData(["userChatInfo"], {
                activeChatId: CHAT_B,
                recentChatIds: [CHAT_B, CHAT_A],
            });
        });

        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-url-chat-id",
            CHAT_A,
        );
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-chat-id",
            CHAT_A,
        );
        expect(screen.getByTestId("mock-canvas")).toHaveAttribute(
            "data-chat-id",
            CHAT_A,
        );
        expect(
            axios.get.mock.calls.some(([url]) =>
                String(url).startsWith(`/api/chats/${CHAT_B}`),
            ),
        ).toBe(false);
    });

    it("never leaks the previous chat payload while navigating to a different uncached chat", async () => {
        mockParams = { id: CHAT_A };
        mockPathname = `/chat/${CHAT_A}`;

        let resolveChatB;
        axios.get.mockImplementation((url) => {
            if (url.startsWith(`/api/chats/${CHAT_A}`)) {
                return Promise.resolve({
                    data: {
                        _id: CHAT_A,
                        title: "Chat A",
                        messages: [
                            { _id: "a1", payload: "Secret from A" },
                            { _id: "a2", payload: "Reply from A" },
                        ],
                    },
                });
            }
            if (url.startsWith(`/api/chats/${CHAT_B}`)) {
                return new Promise((resolve) => {
                    resolveChatB = resolve;
                });
            }
            return Promise.reject(new Error(`Unexpected GET ${url}`));
        });
        axios.put.mockResolvedValue({
            data: { activeChatId: CHAT_A, recentChatIds: [CHAT_A] },
        });

        const { Wrapper } = createHarness();
        const { rerender } = render(
            <Wrapper>
                <Chat chatIdOverride={CHAT_A} />
            </Wrapper>,
        );

        await waitFor(() => {
            expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
                "data-chat-id",
                CHAT_A,
            );
        });
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-message-count",
            "2",
        );

        // Navigate to CHAT_B while its fetch is still pending.
        mockParams = { id: CHAT_B };
        mockPathname = `/chat/${CHAT_B}`;
        rerender(
            <Wrapper>
                <Chat chatIdOverride={CHAT_B} />
            </Wrapper>,
        );

        // Must NOT expose CHAT_A's object or messages under CHAT_B.
        const loadingContent = screen.getByTestId("mock-chat-content");
        expect(loadingContent).toHaveAttribute("data-url-chat-id", CHAT_B);
        expect(loadingContent).toHaveAttribute("data-chat-id", "");
        expect(loadingContent).toHaveAttribute("data-message-count", "");

        await act(async () => {
            resolveChatB({
                data: {
                    _id: CHAT_B,
                    title: "Chat B",
                    messages: [],
                },
            });
        });

        await waitFor(() => {
            expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
                "data-chat-id",
                CHAT_B,
            );
        });
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-message-count",
            "0",
        );
    });

    it("keeps /write (<Chat /> with no URL chat ID) pinned to its window chat when another window changes activeChatId", async () => {
        mockParams = {};
        mockPathname = "/write";

        axios.get.mockImplementation(async (url) => {
            if (url === "/api/chats/active") {
                return {
                    data: { activeChatId: CHAT_A, recentChatIds: [CHAT_A] },
                };
            }
            if (url.startsWith(`/api/chats/${CHAT_A}`)) {
                return {
                    data: { _id: CHAT_A, title: "Write Chat A", messages: [] },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { queryClient, Wrapper } = createHarness();

        render(
            <Wrapper>
                <Chat />
            </Wrapper>,
        );

        await waitFor(() => {
            expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
                "data-chat-id",
                CHAT_A,
            );
        });
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-url-chat-id",
            CHAT_A,
        );

        act(() => {
            queryClient.setQueryData(["userChatInfo"], {
                activeChatId: CHAT_B,
                recentChatIds: [CHAT_B, CHAT_A],
            });
        });

        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-chat-id",
            CHAT_A,
        );
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-url-chat-id",
            CHAT_A,
        );
    });

    it("keeps docked ChatBox pinned to its window chat when another window changes activeChatId", async () => {
        mockPathname = "/home";
        writeWindowPinnedChatId(CHAT_A);

        axios.get.mockImplementation(async (url) => {
            if (url.startsWith(`/api/chats/${CHAT_A}`)) {
                return {
                    data: { _id: CHAT_A, title: "Docked Chat A", messages: [] },
                };
            }
            throw new Error(`Unexpected GET ${url}`);
        });

        const { queryClient, Wrapper } = createHarness({
            chatBoxPosition: "docked",
        });

        queryClient.setQueryData(["userChatInfo"], {
            activeChatId: CHAT_B,
            recentChatIds: [CHAT_B, CHAT_A],
        });

        render(
            <Wrapper>
                <ChatBox />
            </Wrapper>,
        );

        await waitFor(() => {
            expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
                "data-chat-id",
                CHAT_A,
            );
        });
        expect(screen.getByTestId("mock-chat-content")).toHaveAttribute(
            "data-url-chat-id",
            CHAT_A,
        );
        expect(
            axios.get.mock.calls.some(([url]) =>
                String(url).startsWith(`/api/chats/${CHAT_B}`),
            ),
        ).toBe(false);
    });
});
