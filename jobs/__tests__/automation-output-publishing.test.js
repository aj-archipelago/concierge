/** @jest-environment node */
import automationRunTask from "../tasks/automation-run.mjs";
import Automation from "../../app/api/models/automation.js";
import Task from "../../app/api/models/task.mjs";
import User from "../../app/api/models/user.mjs";
import {
    prepareAssistantTurn,
    parkAssistantTurn,
} from "../../app/api/utils/assistant-coordination.mjs";
import {
    checkMediaFile,
    uploadBufferToMediaService,
} from "../../app/api/utils/media-service-utils.js";
import {
    listAutomationSupportingFiles,
    writeAutomationOutputFile,
} from "../../app/api/automations/utils.js";
import {
    readTaskOutputFile,
    TASK_HTML_OUTPUT_ERROR,
} from "../../app/api/utils/task-html-output.mjs";
jest.mock("../../app/api/models/assistant-task-connections.js", () => ({
    findAssistantTaskConnections: async () => null,
}));
jest.mock("../../app/api/utils/assistant-coordination.mjs", () => ({
    prepareAssistantTurn: jest.fn(async (_task, _entity, prompt) => ({
        turn: 0,
        prompt,
    })),
    parkAssistantTurn: jest.fn(async () => false),
}));
jest.mock("../../app/api/utils/agent-tool-capabilities.mjs", () => ({
    issueAgentToolsToken: jest.fn(async () => "test-token"),
}));
jest.mock("../../app/api/utils/colleagues.js", () => ({}));

jest.mock("../../app/api/models/automation.js", () => ({
    __esModule: true,
    default: { findOne: jest.fn(), findByIdAndUpdate: jest.fn() },
}));
jest.mock("../../app/api/models/task.mjs", () => ({
    __esModule: true,
    default: { findByIdAndUpdate: jest.fn(), findOne: jest.fn() },
}));
jest.mock("../../app/api/models/user.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn() },
}));
jest.mock("../graphql.mjs", () => ({
    QUERIES: { SYS_ENTITY_AGENT: "agent-query" },
}));
jest.mock("../../app/api/utils/shareAccess.js", () => ({}));
jest.mock("../../app/api/utils/media-service-utils.js", () => ({
    checkMediaFile: jest.fn(),
    uploadBufferToMediaService: jest.fn(),
}));
jest.mock("../../app/api/utils/mcp-agent-config.js", () => ({
    buildMcpAgentConfigForUser: jest.fn(async () => ({})),
}));
jest.mock("../../app/api/automations/utils.js", () => ({
    ...jest.requireActual("../../app/api/automations/utils.js"),
    writeAutomationOutputFile: jest.fn(
        async ({ taskId, filename }) =>
            `automations/brief/outputs/${taskId}/${filename}`,
    ),
    listAutomationSupportingFiles: jest.fn(async () => []),
    readAutomationContent: jest.fn(async () => "Make a report."),
}));
jest.mock("../../app/api/utils/task-html-output.mjs", () => ({
    ...jest.requireActual("../../app/api/utils/task-html-output.mjs"),
    readTaskOutputFile: jest.fn(),
}));

const attempt = "12345678-1234-1234-1234-123456789abc";
const metadata = {
    automationId: "automation",
    automationSlug: "brief",
    outputAttemptId: attempt,
    userId: "user",
};
const directory = `automations/brief/outputs/run/draft-${attempt}`;
const report =
    "<html><body><h1>Report</h1><p>Today's result.</p></body></html>";

beforeEach(() => {
    jest.clearAllMocks();
    Automation.findOne.mockResolvedValue({
        _id: "automation",
        name: "Brief",
        slug: "brief",
        producesHtml: true,
        enabled: false,
    });
    Automation.findByIdAndUpdate.mockResolvedValue({});
    Task.findByIdAndUpdate.mockResolvedValue({});
    Task.findOne.mockReturnValue({ sort: () => ({ lean: async () => null }) });
    User.findById.mockResolvedValue({ _id: "user", contextId: "user-context" });
    readTaskOutputFile.mockResolvedValue(null);
});

test("a placeholder response publishes the saved report and records its provenance", async () => {
    readTaskOutputFile.mockImplementation(async (path) =>
        path === `${directory}/result.json`
            ? JSON.stringify({
                  summary: "Ready",
                  html: report,
                  widgetHtml: "<p>Brief</p>",
              })
            : null,
    );
    const result = await automationRunTask.saveAutomationResult({
        taskId: "run",
        userId: "user",
        metadata,
        rawResult: JSON.stringify({
            html: "<!doctype html>... (complete document written to output.json)",
        }),
    });
    expect(writeAutomationOutputFile).toHaveBeenCalledTimes(2);
    expect(writeAutomationOutputFile).toHaveBeenCalledWith(
        expect.objectContaining({
            taskId: "run",
            filename: "index.html",
            content: expect.stringContaining("Today's result"),
        }),
    );
    expect(result.outputPublishing.source).toBe(`${directory}/result.json`);
    expect(JSON.parse(result.result).html).toContain("Today's result");
    expect(result.result).not.toContain("written to output.json");
    expect(Automation.findByIdAndUpdate).toHaveBeenCalledWith(
        "automation",
        expect.objectContaining({
            $set: expect.objectContaining({ latestRunTaskId: "run" }),
        }),
    );
});

test("missing valid output does not write files or replace the previous report", async () => {
    await expect(
        automationRunTask.saveAutomationResult({
            taskId: "run",
            userId: "user",
            metadata,
            rawResult: "Done. Saved to scratch/output.json.",
        }),
    ).rejects.toMatchObject({ code: TASK_HTML_OUTPUT_ERROR });
    expect(writeAutomationOutputFile).not.toHaveBeenCalled();
    expect(Task.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(Automation.findByIdAndUpdate).not.toHaveBeenCalled();
});

test("a publishing failure is returned without throwing into agent retries", async () => {
    await expect(
        automationRunTask.handleCompletion("run", "Done.", {}, metadata),
    ).resolves.toEqual({
        error: expect.stringContaining("previous report was kept"),
    });
    expect(writeAutomationOutputFile).not.toHaveBeenCalled();
    expect(Automation.findByIdAndUpdate.mock.calls).toEqual([
        ["automation", { $unset: { schedulerLockedAt: 1 } }],
    ]);
});

test("invalid widget HTML falls back to the valid full report", async () => {
    const result = await automationRunTask.saveAutomationResult({
        taskId: "run",
        userId: "user",
        metadata,
        rawResult: JSON.stringify({
            html: report,
            widgetHtml: "<!doctype html>...",
        }),
    });
    expect(writeAutomationOutputFile).toHaveBeenCalledTimes(1);
    expect(result.outputPublishing.widgetOmitted).toBe(true);
    expect(Automation.findByIdAndUpdate).toHaveBeenCalledWith(
        "automation",
        expect.objectContaining({ $unset: { latestWidgetHtmlOutputPath: 1 } }),
    );
});

test("plain-text automations retain their existing result behavior", async () => {
    Automation.findOne.mockResolvedValue({
        _id: "automation",
        slug: "brief",
        producesHtml: false,
    });
    const result = await automationRunTask.saveAutomationResult({
        taskId: "run",
        userId: "user",
        metadata,
        rawResult: "No updates today.",
    });
    expect(result.result).toBe("No updates today.");
    expect(readTaskOutputFile).not.toHaveBeenCalled();
});

test("large HTML results remain complete in files and fit in an encrypted task document", async () => {
    const body = "<p>Complete report content.</p>".repeat(90000);
    const result = await automationRunTask.saveAutomationResult({
        taskId: "large-run",
        userId: "user",
        metadata,
        rawResult: JSON.stringify({
            summary: "Full report",
            html: `<html><body>${body}</body></html>`,
            widgetHtml: "<p>Widget</p>",
        }),
    });
    const saved = Object.fromEntries(
        writeAutomationOutputFile.mock.calls.map(([x]) => [x.filename, x]),
    );
    expect(saved["index.html"].content).toContain(body);
    expect(
        JSON.parse(JSON.parse(saved["result.json"].content).result).html,
    ).toBe(saved["index.html"].content);
    expect(result.resultFilePath).toBe(
        "automations/brief/outputs/large-run/result.json",
    );
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(16000);
    const update = Task.findByIdAndUpdate.mock.calls[0][1];
    expect(update["automation.htmlOutputPath"]).toBe(
        "automations/brief/outputs/large-run/index.html",
    );
    expect(update["automation.widgetHtmlOutputPath"]).toBe(
        "automations/brief/outputs/large-run/widget.html",
    );
    expect(
        Automation.findByIdAndUpdate.mock.invocationCallOrder[0],
    ).toBeGreaterThan(Task.findByIdAndUpdate.mock.invocationCallOrder[0]);
});

test("a failed task save leaves the previous published report selected", async () => {
    Task.findByIdAndUpdate.mockRejectedValueOnce(
        new Error("database unavailable"),
    );
    await expect(
        automationRunTask.saveAutomationResult({
            taskId: "run",
            userId: "user",
            metadata,
            rawResult: JSON.stringify({ html: report }),
        }),
    ).rejects.toThrow("database unavailable");
    expect(Automation.findByIdAndUpdate).not.toHaveBeenCalled();
});

test("each start gets a fresh persisted destination and gives its cloud path to the agent", async () => {
    const job = {
        data: {
            taskId: "run",
            userId: "user",
            metadata: { automationId: "automation" },
        },
        client: {
            query: jest.fn(async () => ({
                data: { sys_entity_agent: { result: "request" } },
            })),
        },
    };
    await automationRunTask.startRequest(job);
    const first = job.data.metadata.outputAttemptId;
    await automationRunTask.startRequest(job);
    const second = job.data.metadata.outputAttemptId;
    expect(first).not.toBe(second);
    expect(job.data.metadata.outputAttemptIds).toEqual([first, second]);
    expect(Task.findByIdAndUpdate).toHaveBeenCalledWith(
        "run",
        expect.objectContaining({
            $set: expect.objectContaining({
                metadata: expect.objectContaining({ outputAttemptId: second }),
            }),
        }),
    );
    const prompt =
        job.client.query.mock.calls[1][0].variables.chatHistory[1].content.join(
            "\n",
        );
    expect(prompt).toContain(
        `/workspace/files/automations/brief/outputs/run/draft-${second}`,
    );
    expect(prompt).not.toContain(first);
});

test("existing attachments retain order, conversions and owner scope when metadata lookups miss", async () => {
    const files = Array.from({ length: 13 }, (_, i) => ({
        name: `automations/brief/input-${i}`,
        filename: `input-${i}`,
        displayFilename: `Input ${i}`,
        url: `https://fixture.invalid/list/${i}`,
        hash: `hash-${i}`,
        gcs: `gs://fixture/${i}`,
        contentType: i === 1 ? "image/png" : "application/pdf",
    }));
    const missingUrls = [0, 4, 5, 6, 7];
    for (const i of missingUrls) delete files[i].url;
    files[2].converted = {
        url: "https://fixture.invalid/existing.txt",
        blobPath: "existing.txt",
        mimeType: "text/plain",
    };
    listAutomationSupportingFiles.mockResolvedValueOnce(files);
    Task.findOne.mockReturnValueOnce({
        sort: () => ({
            lean: async () => ({
                _id: "previous",
                automation: {
                    htmlOutputPath:
                        "automations/brief/outputs/previous/index.html",
                },
            }),
        }),
    });
    let active = 0;
    let peak = 0;
    checkMediaFile.mockImplementation(
        async ({ blobPath, storageTarget, ensureBackup, fallbackToHash }) => {
            expect(ensureBackup).toBe(false);
            expect(fallbackToHash).toBe(false);
            expect(storageTarget).toMatchObject({
                userContextId: "user-context",
                fileScope: "automations",
            });
            peak = Math.max(peak, ++active);
            await new Promise((resolve) =>
                setTimeout(resolve, blobPath === files[0].name ? 8 : 1),
            );
            active--;
            if (blobPath === files[0].name)
                return {
                    url: "https://fixture.invalid/original.pdf",
                    converted: {
                        shortLivedUrl: "https://fixture.invalid/converted.txt",
                        blobPath: "converted.txt",
                        mimeType: "text/plain",
                        hash: "converted-hash",
                        gcs: "gs://fixture/converted",
                    },
                };
            return null;
        },
    );
    const job = {
        data: {
            taskId: "run",
            userId: "user",
            metadata: { automationId: "automation" },
        },
        client: {
            query: jest.fn(async () => ({
                data: { sys_entity_agent: { result: "request" } },
            })),
        },
    };
    await automationRunTask.startRequest(job);
    const parts =
        job.client.query.mock.calls[0][0].variables.chatHistory[1].content;
    const attachments = parts
        .map((part) => JSON.parse(part))
        .filter((part) => part.type !== "text");
    expect(attachments.map((attachment) => attachment.displayFilename)).toEqual(
        [
            ...files.map((file) => file.displayFilename),
            "previous-run-output.html",
        ],
    );
    expect(peak).toBe(4);
    expect(checkMediaFile.mock.calls.map(([arg]) => arg.blobPath)).toEqual([
        ...missingUrls.map((i) => files[i].name),
        "automations/brief/outputs/previous/index.html",
    ]);
    expect(attachments[4].file).toBe(files[4].name);
    for (const attachment of attachments) {
        expect(attachment).toMatchObject({
            userId: "user-context",
            contextId: "user-context",
            fileScope: "automations",
        });
    }
    expect(attachments[0]).toMatchObject({
        type: "file",
        automationFileRole: "supporting_file",
        file: "https://fixture.invalid/converted.txt",
        blobPath: "converted.txt",
        mimeType: "text/plain",
        hash: "converted-hash",
        gcs: "gs://fixture/converted",
    });
    expect(attachments[1]).toMatchObject({
        type: "image_url",
        image_url: { url: files[1].url },
        blobPath: files[1].name,
        mimeType: "image/png",
        hash: files[1].hash,
        gcs: files[1].gcs,
    });
    expect(attachments[2]).toMatchObject({
        file: files[2].converted.url,
        blobPath: "existing.txt",
        mimeType: "text/plain",
    });
    expect(attachments.at(-1)).toMatchObject({
        type: "file",
        automationFileRole: "previous_run_output",
        file: "automations/brief/outputs/previous/index.html",
    });
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
});

test("a resumed turn receives the current output destination above its old brief", async () => {
    prepareAssistantTurn.mockResolvedValueOnce({
        turn: 1,
        prompt: "Earlier handoff: /workspace/files/automations/brief/outputs/run/draft-old/result.json",
    });
    const job = {
        data: {
            taskId: "run",
            userId: "user",
            metadata: { automationId: "automation", outputAttemptId: attempt },
        },
        client: {
            query: jest.fn(async () => ({
                data: { sys_entity_agent: { result: "request" } },
            })),
        },
    };
    await automationRunTask.startRequest(job);
    const messages = job.client.query.mock.calls[0][0].variables.chatHistory;
    expect(messages[0].content.join("\n")).toContain(
        `/workspace/files/automations/brief/outputs/run/draft-${job.data.metadata.outputAttemptId}`,
    );
    expect(messages[0].content.join("\n")).toContain("supersedes");
    expect(messages[1].content.join("\n")).toContain("draft-old");
});

test("waiting tasks do not publish partial files", async () => {
    parkAssistantTurn.mockResolvedValueOnce(true);
    expect(
        await automationRunTask.handleCompletion(
            "run",
            "Waiting",
            {},
            metadata,
        ),
    ).toEqual({ assistantWaiting: true });
    expect(readTaskOutputFile).not.toHaveBeenCalled();
    expect(writeAutomationOutputFile).not.toHaveBeenCalled();
});

test("recovered file output passes citation validation before any write", async () => {
    readTaskOutputFile.mockResolvedValueOnce(
        JSON.stringify({
            html: "<p>Claim :cd_source[source-id]</p>",
            widgetHtml: "<p>Brief</p>",
        }),
    );
    await expect(
        automationRunTask.saveAutomationResult({
            taskId: "run",
            userId: "user",
            metadata,
            rawResult: "Written to file.",
        }),
    ).rejects.toMatchObject({ code: "HTML_CITATION_FORMAT" });
    expect(writeAutomationOutputFile).not.toHaveBeenCalled();
    expect(Automation.findByIdAndUpdate).not.toHaveBeenCalled();
});

test("a publishing failure retains diagnostics in encrypted task data without publishing output", async () => {
    const result = await automationRunTask.handleCompletion(
        "run",
        "Done. Saved to scratch/output.json.",
        {},
        metadata,
    );
    expect(result.error).toContain("previous report was kept");
    expect(Task.findByIdAndUpdate).toHaveBeenCalledWith("run", {
        $set: {
            data: {
                outputPublishingFailure: expect.objectContaining({
                    directory,
                    responsePreview: "Done. Saved to scratch/output.json.",
                }),
            },
        },
    });
    expect(writeAutomationOutputFile).not.toHaveBeenCalled();
    expect(Automation.findByIdAndUpdate.mock.calls).toEqual([
        ["automation", { $unset: { schedulerLockedAt: 1 } }],
    ]);
});
