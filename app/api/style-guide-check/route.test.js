/** @jest-environment node */
import { POST } from "./route.js";
import { getCurrentUser } from "../utils/auth";
import { getClient } from "../utils/cortex-client.js";
import Run from "../models/run";

jest.mock("../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../utils/cortex-client.js", () => ({
    getClient: jest.fn(),
    QUERIES: {
        getWorkspacePromptQuery: jest.fn(),
        getWorkspaceAgentQuery: jest.fn(),
    },
}));
jest.mock("../models/run", () => ({ create: jest.fn() }));

it.each([false, true])(
    "a signed-in editor requests read access to shared guides (agent mode %s)",
    async (agentMode) => {
        getCurrentUser.mockResolvedValue({
            _id: "editor",
            contextId: "user-context",
        });
        const pathway = agentMode
            ? "run_workspace_agent"
            : "run_workspace_prompt";
        const query = jest
            .fn()
            .mockResolvedValue({ data: { [pathway]: { result: "Edited." } } });
        getClient.mockReturnValue({ query });
        Run.create.mockResolvedValue({ _id: "run-id" });
        const response = await POST({
            json: async () => ({ text: "Draft.", agentMode }),
        });
        expect(response.status).toBe(200);
        const plan = query.mock.calls[0][0].variables.fileAccessPlan;
        expect(
            plan.find((target) => target.workspaceId === "style-guide-check"),
        ).toEqual({
            kind: "app-shared",
            workspaceId: "style-guide-check",
        });
    },
);
