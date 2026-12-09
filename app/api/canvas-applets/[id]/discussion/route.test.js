/** @jest-environment node */
import { POST } from "./route";
import { getCurrentUser } from "../../../utils/auth";
import { loadAppletWithAccess } from "../../registry";
import { getAppletDiscussionChatId } from "../../discussions";
jest.mock("../../../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../registry", () => ({ loadAppletWithAccess: jest.fn() }));
jest.mock("../../discussions", () => ({
    getAppletDiscussionChatId: jest.fn(),
}));
const user = { _id: "507f191e810c19729de860aa" };
const applet = { _id: "507f191e810c19729de860bb", name: "App" };
const open = (id = applet._id) => POST({}, { params: Promise.resolve({ id }) });
beforeEach(() => {
    jest.resetAllMocks();
    getCurrentUser.mockResolvedValue(user);
    loadAppletWithAccess.mockResolvedValue(applet);
    getAppletDiscussionChatId.mockResolvedValue("507f191e810c19729de860cc");
});
test("checks current editor access before resolving the user's discussion", async () => {
    expect((await open()).status).toBe(200);
    expect(loadAppletWithAccess).toHaveBeenCalledWith(user, applet._id, {
        requireEditor: true,
    });
    expect(getAppletDiscussionChatId).toHaveBeenCalledWith(user, applet);
});
test.each([403, 404])(
    "refuses revoked or missing apps (%s)",
    async (status) => {
        loadAppletWithAccess.mockRejectedValue(
            Object.assign(new Error("Forbidden"), { status }),
        );
        expect((await open()).status).toBe(status);
        expect(getAppletDiscussionChatId).not.toHaveBeenCalled();
    },
);
test("rejects signed-out and invalid requests without touching discussions", async () => {
    expect((await open("invalid")).status).toBe(400);
    getCurrentUser.mockResolvedValue(null);
    expect((await open()).status).toBe(401);
    expect(getAppletDiscussionChatId).not.toHaveBeenCalled();
});
