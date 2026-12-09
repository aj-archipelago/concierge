/** @jest-environment node */
import automationWorker from "../tasks/automation-run.mjs";
import worker from "../tasks/published-task-run.mjs";
import Publication from "../../app/api/models/task-publication.js";
import { findAssistantTaskConnections } from "../../app/api/models/assistant-task-connections.js";
import Automation from "../../app/api/models/automation.js";
import User from "../../app/api/models/user.mjs";
import { requireColleague } from "../../app/api/utils/colleagues.js";
import { buildMcpAgentConfigForUser } from "../../app/api/utils/mcp-agent-config.js";
import { listMediaFiles } from "../../app/api/utils/media-service-utils.js";
import { fetchPublicFileBytes } from "../../app/api/utils/publicMediaUrlValidation.js";
import {
    listAutomationSupportingFiles,
    writeAutomationOutputFile,
} from "../../app/api/automations/utils.js";
jest.mock("../../app/api/utils/assistant-coordination.mjs", () => ({}));
jest.mock("@apollo/client/index.js", () => ({ gql: require("graphql-tag") }));
jest.mock("../../app/api/models/task-publication.js", () => ({
    findOne: jest.fn(),
}));
jest.mock("../../app/api/models/assistant-task-connections.js", () => ({
    findAssistantTaskConnections: jest.fn(),
}));
jest.mock("../../app/api/models/automation.js", () => ({ findOne: jest.fn() }));
jest.mock("../../app/api/models/user.mjs", () => ({ findById: jest.fn() }));
jest.mock("../../app/api/utils/colleagues.js", () => ({
    requireColleague: jest.fn(),
}));
jest.mock("../../app/api/utils/mcp-agent-config.js", () => ({
    buildMcpAgentConfigForUser: jest.fn(),
}));
jest.mock("../../app/api/utils/media-service-utils.js", () => ({
    listMediaFiles: jest.fn(),
}));
jest.mock("../../app/api/utils/publicMediaUrlValidation.js", () => ({
    fetchPublicFileBytes: jest.fn(),
}));
jest.mock("../../app/api/automations/utils.js", () => ({
    readAutomationContent: async () => "Summarize only the six input issues.",
    listAutomationSupportingFiles: jest.fn(async () => [
        {
            blobPath: "automations/weekly/template.png",
            url: "https://example.org/template.png",
            mimeType: "image/png",
        },
    ]),
    writeAutomationOutputFile: jest.fn(
        async () => "automations/weekly/outputs/run/result.json",
    ),
}));
const task = {
    _id: "task",
    entityId: "assistant",
    slug: "weekly",
    name: "Weekly",
    outputInstructions: "Return email HTML",
};
const actor = {
    _id: "publisher",
    contextId: "owner-context",
    contextKey: "private key",
    personalEntityId: "personal",
};
const publication = {
    _id: "a".repeat(64),
    automationId: "task",
    assistantId: "assistant",
    connectorKeys: [],
    assistantConnectorKeys: ["jira"],
    bridgeToken: "internal-key",
};
const job = {
    data: {
        taskId: "run",
        userId: "publisher",
        metadata: {
            generation: "generation",
            publicationId: publication._id,
            automationId: "task",
            text: "Six tickets",
        },
    },
    client: { query: jest.fn() },
};
let binding;
beforeEach(() => {
    jest.clearAllMocks();
    binding = {
        _id: "assistant",
        owner: "assistant-author",
        bridgeToken: "test-binding-key",
        connectorKeys: ["jira"],
    };
    Publication.findOne.mockImplementation(() => ({
        select: () => ({ lean: async () => publication }),
    }));
    findAssistantTaskConnections.mockImplementation(async () => binding);
    Automation.findOne.mockResolvedValue(task);
    User.findById.mockImplementation(async (id) =>
        id === "publisher"
            ? actor
            : { _id: "assistant-author", contextId: "author-context" },
    );
    requireColleague.mockImplementation(async (u) => ({
        id: "assistant",
        isOwner: u._id === "assistant-author",
        agentContext: "applet-shared:" + "a".repeat(24),
    }));
    buildMcpAgentConfigForUser.mockResolvedValue({
        mcpConfig: JSON.stringify({
            jira: {
                url: "https://jira.example",
                headers: { Authorization: "Bearer delegated-token" },
            },
        }),
    });
    listMediaFiles.mockResolvedValue([
        {
            blobPath: "applet-shared/skills/jira/SKILL.md",
            url: "https://example.org/skill",
        },
    ]);
    fetchPublicFileBytes.mockResolvedValue(
        Buffer.from("Use the supplied Jira IDs."),
    );
    job.client.query.mockResolvedValue({
        data: { sys_entity_agent: { result: "subscription" } },
    });
});
test("published run signs the assigned Assistant, attaches its skill and Task file and selects only the delegated account", async () => {
    expect(await worker.startRequest(job)).toBe("subscription");
    expect(buildMcpAgentConfigForUser).toHaveBeenCalledWith(
        expect.objectContaining({ _id: "assistant-author" }),
        { headless: true, allowedServerKeys: ["jira"] },
    );
    const { variables } = job.client.query.mock.calls[0][0];
    const prompt = JSON.stringify(variables.chatHistory);
    expect(prompt).toContain("Use the supplied Jira IDs.");
    expect(prompt).toContain(task.outputInstructions);
    expect(prompt).toContain("template.png");
    expect(prompt).not.toContain("delegated-token");
    expect(variables.entityId).toBe("assistant");
    expect(variables.agentToolsToken).toBeUndefined();
    expect(variables.fileAccessPlan).toBeUndefined();
    expect(variables.contextKey).toBeUndefined();
    expect(variables.scope).not.toContain(publication.bridgeToken);
});
test("revocation and reassignment stop the queued run before it contacts the model", async () => {
    binding.connectorKeys = [];
    await expect(worker.startRequest(job)).rejects.toThrow("removed");
    expect(job.client.query).not.toHaveBeenCalled();
    requireColleague.mockResolvedValue({ id: "different-assistant" });
    await expect(worker.startRequest(job)).rejects.toThrow("changed");
});
test("large raw outputs are saved for the API receipt and small results are returned verbatim", async () => {
    const html = "<html>Email</html>";
    expect(await worker.handleCompletion("run", html, null, {})).toEqual({
        result: html,
    });
    expect(
        await worker.handleCompletion("run", "x".repeat(300000), null, {
            userId: "publisher",
            automationSlug: "weekly",
        }),
    ).toHaveProperty("resultFilePath");
    expect(writeAutomationOutputFile).toHaveBeenCalledWith(
        expect.objectContaining({ taskId: "run", filename: "result.json" }),
    );
});

test.each(["manual", "scheduled"])(
    "%s Task uses its assigned Assistant's connection and run inputs",
    async (trigger) => {
        const ordinary = {
            ...job,
            data: {
                ...job.data,
                metadata: {
                    automationId: "task",
                    trigger,
                    inputs: { tickets: 6 },
                },
            },
        };
        expect(await automationWorker.startRequest(ordinary)).toBe(
            "subscription",
        );
        expect(findAssistantTaskConnections).toHaveBeenCalledWith("assistant", {
            withToken: true,
        });
        const { variables } = job.client.query.mock.calls[0][0];
        expect(JSON.parse(variables.scope).slice(0, 5)).toEqual([
            "assistant",
            "assistant",
            "run",
            "assistant",
            "owner-context",
        ]);
        expect(JSON.parse(variables.mcpConfig).jira.url).toBe(
            "https://jira.example",
        );
        expect(
            JSON.parse(JSON.parse(variables.chatHistory[1].content[0]).text)
                .inputs,
        ).toEqual({ tickets: 6 });
    },
);

test("a failed supporting file listing stops before the model starts", async () => {
    listAutomationSupportingFiles.mockRejectedValueOnce(
        new Error("Storage offline"),
    );
    await expect(worker.startRequest(job)).rejects.toThrow("Storage offline");
    expect(listAutomationSupportingFiles).toHaveBeenCalledWith(
        actor.contextId,
        task.slug,
        { throwOnError: true },
    );
    expect(job.client.query).not.toHaveBeenCalled();
});
