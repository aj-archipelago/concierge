import { act, renderHook } from "@testing-library/react";
import { toast } from "react-toastify";
import useOpenAppletDiscussion from "../useOpenAppletDiscussion";
import { openAppletDiscussionInChat } from "../../utils/openCanvasApplet";

const mockRouter = { push: jest.fn() };
const mockQueryClient = { invalidateQueries: jest.fn() };
const mockT = (key) => key;
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@tanstack/react-query", () => ({
    useQueryClient: () => mockQueryClient,
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock("react-toastify", () => ({ toast: { error: jest.fn() } }));
jest.mock("../../utils/openCanvasApplet", () => ({
    openAppletDiscussionInChat: jest.fn(),
}));
beforeEach(() => jest.resetAllMocks());

test("repeated clicks make one request and disable the action until navigation is ready", async () => {
    let finish;
    openAppletDiscussionInChat.mockReturnValue(
        new Promise((resolve) => {
            finish = resolve;
        }),
    );
    const { result } = renderHook(() => useOpenAppletDiscussion());
    let first, second;
    act(() => {
        first = result.current.openDiscussion({ _id: "app" }, "widget");
        second = result.current.openDiscussion({ _id: "app" }, "widget");
    });
    expect(first).toBe(second);
    expect(openAppletDiscussionInChat).toHaveBeenCalledTimes(1);
    expect(result.current.isOpening).toBe(true);
    await act(async () => {
        finish("chat");
        await first;
    });
    expect(result.current.isOpening).toBe(false);
});

test("failed opens show an error and allow a new attempt", async () => {
    openAppletDiscussionInChat.mockRejectedValueOnce(
        new Error("Permission revoked"),
    );
    const { result } = renderHook(() => useOpenAppletDiscussion());
    await act(async () => {
        expect(await result.current.openDiscussion({ _id: "app" })).toBe(false);
    });
    expect(toast.error).toHaveBeenCalledWith("Permission revoked");
    openAppletDiscussionInChat.mockResolvedValue("chat");
    await act(async () => {
        expect(await result.current.openDiscussion({ _id: "app" })).toBe(true);
    });
    expect(openAppletDiscussionInChat).toHaveBeenCalledTimes(2);
});
