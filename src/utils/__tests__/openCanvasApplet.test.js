/**
 * @jest-environment node
 */

import {
    openCanvasAppletInChat,
    openAppletDiscussionInChat,
    loadCanvasApplet,
} from "@/src/utils/openCanvasApplet";

jest.mock("@/src/stores/chatSlice", () => ({
    openCanvas: jest.fn((payload) => ({ type: "openCanvas", payload })),
    setActiveCanvasChat: jest.fn((chatId) => ({
        type: "setActiveCanvasChat",
        payload: chatId,
    })),
}));

describe("openCanvasAppletInChat", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        global.fetch = jest.fn();
    });

    it("opens a fetched applet in a new chat", async () => {
        global.fetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                _id: "applet-1",
                name: "Timer",
                html: "<html>timer</html>",
            }),
        });

        const dispatch = jest.fn();
        const router = { push: jest.fn() };
        const addChat = {
            mutateAsync: jest.fn().mockResolvedValue({ _id: "chat-1" }),
        };

        await openCanvasAppletInChat({
            appletId: "applet-1",
            addChat,
            dispatch,
            router,
        });

        expect(addChat.mutateAsync).toHaveBeenCalledWith({
            messages: [],
            title: "Timer",
        });
        expect(dispatch).toHaveBeenCalledTimes(2);
        expect(router.push).toHaveBeenCalledWith("/chat/chat-1");
    });

    it("throws when the applet cannot be loaded", async () => {
        global.fetch.mockResolvedValueOnce({
            ok: false,
            status: 404,
        });

        await expect(
            openCanvasAppletInChat({
                appletId: "missing-applet",
                addChat: { mutateAsync: jest.fn() },
                dispatch: jest.fn(),
                router: { push: jest.fn() },
            }),
        ).rejects.toThrow("Failed to fetch applet: 404");
    });

    it("routes a discussion to its saved chat and carries the requested view", async () => {
        fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ chatId: "chat-1" }),
        });
        const router = { push: jest.fn() };
        const queryClient = { invalidateQueries: jest.fn() };
        await openAppletDiscussionInChat({
            appletId: "applet-1",
            viewMode: "widget",
            router,
            queryClient,
        });
        expect(router.push).toHaveBeenCalledWith(
            "/chat/chat-1?openCanvasApplet=applet-1&appletView=widget&appletDiscussion=1",
        );
        expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
            queryKey: ["chat", "chat-1"],
        });
    });

    it("does not route to a discussion when editor permission was revoked", async () => {
        fetch.mockResolvedValue({ ok: false, status: 403 });
        const router = { push: jest.fn() };
        await expect(
            openAppletDiscussionInChat({ appletId: "applet-1", router }),
        ).rejects.toThrow("permission");
        expect(router.push).not.toHaveBeenCalled();
    });

    it("rechecks access at Canvas load before fetching editable HTML", async () => {
        fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                _id: "applet-1",
                isOwner: false,
                filePath: "https://example.com/file",
            }),
        });
        await expect(
            loadCanvasApplet("applet-1", { requireEditor: true }),
        ).rejects.toThrow("permission");
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("restores the latest saved version when a legacy app has no draft file", async () => {
        fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                _id: "applet-1",
                isOwner: true,
                html: "old body",
                htmlVersions: [{ content: "v1" }, { content: "v2" }],
            }),
        });
        expect(
            await loadCanvasApplet("applet-1", { requireEditor: true }),
        ).toEqual(
            expect.objectContaining({
                htmlContent: "v2",
                appletIsViewingDraft: false,
                appletActiveVersionNumber: 2,
            }),
        );
    });
});
