/** @jest-environment node */
import { POST } from "./route";
import { createBackgroundTask } from "../../../utils/tasks";
import { hasActiveAutomationRun } from "../../utils";
jest.mock("../../../utils/auth", () => ({
    getCurrentUser: async () => ({ _id: "editor" }),
    handleError: (error) =>
        Response.json({ error: error.message }, { status: 500 }),
}));
jest.mock("../../../utils/tasks", () => ({ createBackgroundTask: jest.fn() }));
jest.mock("../../../utils/automation-dispatch-lock.mjs", () => ({
    claimAutomationDispatch: async () => ({ _id: "task" }),
    releaseAutomationDispatch: jest.fn(),
}));
jest.mock("../../utils", () => ({
    AUTOMATION_TASK_TYPE: "automation-run",
    findAutomationForEditor: async () => ({
        automation: { _id: "task", owner: "owner" },
    }),
    hasActiveAutomationRun: jest.fn(),
}));
const request = (body) => ({ json: async () => body });
const params = { params: { id: "task" } };
beforeEach(() => {
    jest.clearAllMocks();
    hasActiveAutomationRun.mockResolvedValue(false);
    createBackgroundTask.mockImplementation(async (args) => {
        await args.beforeCreate();
        return { taskId: "run" };
    });
});
it("binds a retry receipt to the authorized owner and saved task", async () => {
    const body = { requestId: "retry-12345678", owner: "forged" };
    expect((await POST(request(body), params)).status).toBe(200);
    expect(createBackgroundTask).toHaveBeenCalledWith(
        expect.objectContaining({
            userId: "owner",
            idempotencyKey: "manual:task:retry-12345678",
        }),
    );
    expect(hasActiveAutomationRun).toHaveBeenCalledWith("task", "owner");
});
it("rejects overlapping new work and malformed retry IDs", async () => {
    hasActiveAutomationRun.mockResolvedValue(true);
    expect((await POST(request({}), params)).status).toBe(409);
    createBackgroundTask.mockClear();
    expect((await POST(request({ requestId: {} }), params)).status).toBe(400);
    expect(createBackgroundTask).not.toHaveBeenCalled();
});
