import React, { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import reducer, {
    openCanvasForChat,
    setActiveCanvasChat,
    restoreCanvasState,
} from "../../stores/chatSlice";
import useChatAppletCanvas from "../useChatAppletCanvas";
import { loadCanvasApplet } from "../../utils/openCanvasApplet";

const APP = "507f191e810c19729de860aa";
let mockParams, mockPath;
const mockRouter = { replace: jest.fn() };
const mockT = (key) => key;
jest.mock("next/navigation", () => ({
    useRouter: () => mockRouter,
    usePathname: () => mockPath,
    useSearchParams: () => mockParams,
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock("../../utils/openCanvasApplet", () => ({
    loadCanvasApplet: jest.fn(),
}));
let store;
const canvas = {
    type: "html",
    appletId: APP,
    title: "Desk",
    htmlContent: "<p>Desk</p>",
};
const props = {
    activeChatId: "chat-a",
    urlChatId: "chat-a",
    ready: true,
    readOnly: false,
    discussionAppletId: APP,
};
function mount(overrides = {}) {
    return renderHook((values) => useChatAppletCanvas(values), {
        initialProps: { ...props, ...overrides },
        wrapper: ({ children }) => (
            <Provider store={store}>{children}</Provider>
        ),
    });
}
beforeEach(() => {
    jest.clearAllMocks();
    mockParams = new URLSearchParams(
        `openCanvasApplet=${APP}&appletView=widget&appletDiscussion=1&keep=yes`,
    );
    mockPath = "/chat/chat-a";
    store = configureStore({ reducer: { chat: reducer } });
    store.dispatch(setActiveCanvasChat("chat-a"));
    loadCanvasApplet.mockResolvedValue(canvas);
});
test("waits for chat and persisted state, then opens the requested widget in that chat", async () => {
    const { result, rerender } = mount({ ready: false });
    expect(loadCanvasApplet).not.toHaveBeenCalled();
    expect(result.current.isOpening).toBe(true);
    rerender(props);
    await waitFor(() =>
        expect(store.getState().chat.canvasContent?.appletId).toBe(APP),
    );
    expect(loadCanvasApplet).toHaveBeenCalledWith(
        APP,
        expect.objectContaining({ viewMode: "widget", requireEditor: true }),
    );
    expect(mockRouter.replace).toHaveBeenCalledWith("/chat/chat-a?keep=yes", {
        scroll: false,
    });
});
test("a slow app fetch cannot populate a different conversation after navigation", async () => {
    let finish;
    loadCanvasApplet.mockReturnValue(
        new Promise((resolve) => {
            finish = resolve;
        }),
    );
    const { rerender } = mount();
    mockParams = new URLSearchParams();
    mockPath = "/chat/chat-b";
    act(() => store.dispatch(setActiveCanvasChat("chat-b")));
    rerender({
        ...props,
        activeChatId: "chat-b",
        urlChatId: "chat-b",
        discussionAppletId: null,
    });
    await act(async () => finish(canvas));
    expect(store.getState().chat.canvasContent).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
});
test("a direct saved discussion restores its app on a new device", async () => {
    mockParams = new URLSearchParams();
    mount();
    await waitFor(() =>
        expect(store.getState().chat.canvasContent?.appletId).toBe(APP),
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
});

test("late UserState restoration keeps the saved widget view during the same effect flush", () => {
    mockParams = new URLSearchParams();
    renderHook(
        () => {
            useEffect(() => {
                const content = { ...canvas, appletViewMode: "widget" };
                store.dispatch(
                    restoreCanvasState({
                        byChatId: {
                            "chat-a": {
                                canvasContent: content,
                                canvasTabs: [{ id: "tab", content }],
                                activeTabId: "tab",
                            },
                        },
                    }),
                );
            }, []);
            return useChatAppletCanvas(props);
        },
        {
            wrapper: ({ children }) => (
                <Provider store={store}>{children}</Provider>
            ),
        },
    );
    expect(loadCanvasApplet).not.toHaveBeenCalled();
    expect(store.getState().chat.canvasContent.appletViewMode).toBe("widget");
});
test("restored tabs and a user's closed Canvas are preserved on ordinary chat reload", () => {
    mockParams = new URLSearchParams();
    store.dispatch(
        openCanvasForChat({
            chatId: "chat-a",
            canvas: { ...canvas, htmlContent: "local draft" },
        }),
    );
    mount();
    expect(loadCanvasApplet).not.toHaveBeenCalled();
    expect(store.getState().chat.canvasContent.htmlContent).toBe("local draft");
});
test("shared chat readers cannot open an editing deep link", () => {
    mount({ readOnly: true });
    expect(loadCanvasApplet).not.toHaveBeenCalled();
});
test("load failure remains visible and can be retried before discussing the app", async () => {
    loadCanvasApplet.mockRejectedValueOnce(new Error("Cannot load app"));
    const { result } = mount();
    await waitFor(() => expect(result.current.error).toBe("Cannot load app"));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    act(() => result.current.retry());
    await waitFor(() =>
        expect(store.getState().chat.canvasContent?.appletId).toBe(APP),
    );
    expect(result.current.error).toBeNull();
});
