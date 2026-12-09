/** @jest-environment node */
import {
    loadAutomationContext,
    enrichAutomationBlock,
} from "./automation-context.mjs";
import Automation from "../../../models/automation.js";
import Task from "../../../models/task.mjs";

jest.mock("../../../models/automation.js", () => ({
    __esModule: true,
    default: { find: jest.fn() },
}));
jest.mock("../../../models/task.mjs", () => ({
    __esModule: true,
    default: { find: jest.fn() },
}));
jest.mock("../../../automations/utils.js", () => ({
    AUTOMATION_TASK_TYPE: "automation-run",
    parseAutomationTaskOutput: (run) => run.data || {},
    buildHtmlPreview: (html) => html,
    scheduleAutomationRefIdBackfill: jest.fn(),
}));

const automation = {
    _id: "automation",
    latestRunTaskId: "good",
    name: "Brief",
    enabled: true,
};
const good = {
    _id: "good",
    automationRefId: "automation",
    status: "completed",
    createdAt: "2026-09-25T12:00:00Z",
    updatedAt: "2026-09-25T12:02:00Z",
    automation: {
        htmlOutputPath: "good/index.html",
        widgetHtmlOutputPath: "good/widget.html",
    },
    data: { summary: "Saved report" },
};
const failed = {
    _id: "failed",
    automationRefId: "automation",
    status: "failed",
    createdAt: "2026-09-25T13:00:00Z",
};
const blocks = [{ _id: "block", automationId: "automation" }];
const query = (rows) => ({
    sort: () => query(rows),
    limit: () => query(rows),
    lean: async () => rows,
});

beforeEach(() => {
    jest.clearAllMocks();
    Automation.find.mockReturnValue(query([automation]));
});

async function loadBlock() {
    const c = await loadAutomationContext(blocks, "owner");
    return enrichAutomationBlock(
        blocks[0],
        c.automationsById.get("automation"),
        c.latestRunByAutomationId.get("automation"),
        c.reportByAutomationId.get("automation"),
    );
}

test.each(["failed", "pending", "in_progress", "cancelled", "abandoned"])(
    "keeps the report separate from a newer %s attempt",
    async (status) => {
        Task.find.mockReturnValue(query([{ ...failed, status }, good]));
        const block = await loadBlock();
        expect(block.automationRun).toMatchObject({ taskId: "failed", status });
        expect(block.automationReport).toMatchObject({
            taskId: "good",
            status: "completed",
            hasHtmlOutput: true,
            hasWidgetHtml: true,
            updatedAt: good.updatedAt,
        });
        expect(Task.find).toHaveBeenCalledTimes(1);
    },
);

test("loads the saved report beyond the recent attempt window with owner and type scope", async () => {
    Task.find
        .mockReturnValueOnce(query([failed]))
        .mockReturnValueOnce(query([good]));
    expect((await loadBlock()).automationReport.taskId).toBe("good");
    expect(Task.find).toHaveBeenLastCalledWith({
        _id: { $in: ["good"] },
        owner: "owner",
        type: "automation-run",
    });
});

test("does not display a pointer belonging to another automation", async () => {
    Task.find
        .mockReturnValueOnce(query([failed]))
        .mockReturnValueOnce(query([{ ...good, automationRefId: "other" }]));
    expect((await loadBlock()).automationReport).toBeNull();
});

test("a first failure has no report and missing automations disclose no run", async () => {
    Automation.find.mockReturnValue(
        query([{ ...automation, latestRunTaskId: null }]),
    );
    Task.find.mockReturnValue(query([failed]));
    expect((await loadBlock()).automationReport).toBeNull();
    expect(enrichAutomationBlock(blocks[0], null, failed, good)).toMatchObject({
        automationMissing: true,
        automationRun: null,
        automationReport: null,
    });
});

test("a later success replaces the report, and older text reports remain supported", async () => {
    const text = {
        ...failed,
        _id: "text",
        status: "completed",
        data: { summary: "New text report" },
    };
    Task.find.mockReturnValue(query([text, good]));
    expect((await loadBlock()).automationReport).toMatchObject({
        taskId: "text",
        summary: "New text report",
        hasHtmlOutput: false,
    });
});

test("supports a legacy completed report without a denormalized reference", async () => {
    const legacy = {
        ...good,
        automationRefId: null,
        automation: { ...good.automation, automationId: "automation" },
    };
    Task.find.mockReturnValue(query([failed, legacy]));
    expect((await loadBlock()).automationReport.taskId).toBe("good");
});

test("an HTML automation keeps its saved report when a legacy completed attempt has only a summary", async () => {
    Automation.find.mockReturnValue(
        query([{ ...automation, producesHtml: true }]),
    );
    Task.find.mockReturnValue(
        query([
            {
                ...failed,
                status: "completed",
                data: { summary: "No report was generated" },
            },
            good,
        ]),
    );
    expect((await loadBlock()).automationReport.taskId).toBe("good");
});
