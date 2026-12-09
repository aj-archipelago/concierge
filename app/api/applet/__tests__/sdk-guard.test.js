/** @jest-environment node */
import {
    withAppletSdkGuard,
    clearAppletSdkGuardStateForTests,
} from "../sdk-guard.js";
import { getAgentAdmission } from "../agent-admission.js";

jest.mock("../../models/applet.js", () => ({
    __esModule: true,
    default: {
        findById: () => ({ select: () => ({ lean: async () => ({}) }) }),
        updateOne: jest.fn(),
    },
}));
jest.mock("../agent-admission.js", () => ({ getAgentAdmission: jest.fn() }));

const limits = {
    concurrent: 3,
    maxPerWindow: 12,
    windowMs: 60000,
    maxHoldMs: 30,
};
beforeEach(() => {
    clearAppletSdkGuardStateForTests();
    jest.clearAllMocks();
});
afterEach(() => clearAppletSdkGuardStateForTests());

test("a rejected shared admission never starts the agent and returns Retry-After", async () => {
    const run = jest.fn();
    getAgentAdmission.mockReturnValue({
        acquire: async () => {
            throw Object.assign(new Error("Limited"), {
                status: 429,
                code: "APPLET_SDK_USER_LIMITED",
                retryAfter: 1800,
            });
        },
    });
    const response = await withAppletSdkGuard({
        appletId: "applet",
        userId: "user",
        api: "agent.chat",
        limits,
        run,
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("1800");
    expect(run).not.toHaveBeenCalled();
});

test("lease deadline aborts the actual invocation and releases shared capacity once", async () => {
    const release = jest.fn();
    getAgentAdmission.mockReturnValue({ acquire: async () => release });
    let execution;
    const work = withAppletSdkGuard({
        appletId: "applet",
        userId: "user",
        api: "agent.chat",
        limits,
        run: ({ signal }) =>
            new Promise((resolve, reject) => {
                execution = signal;
                signal.addEventListener("abort", () => reject(signal.reason), {
                    once: true,
                });
            }),
    });
    await expect(work).rejects.toMatchObject({ name: "AbortError" });
    expect(execution.aborted).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
});

test("an already disconnected request cannot launch new work", async () => {
    const release = jest.fn(),
        run = jest.fn();
    getAgentAdmission.mockReturnValue({ acquire: async () => release });
    const controller = new AbortController();
    controller.abort();
    await expect(
        withAppletSdkGuard({
            appletId: "applet",
            userId: "user",
            api: "agent.chat",
            limits,
            signal: controller.signal,
            run,
        }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(run).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
});
