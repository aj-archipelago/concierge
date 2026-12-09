import Automation from "../../../models/automation.js";
import Task from "../../../models/task.mjs";
import {
    AUTOMATION_TASK_TYPE,
    buildHtmlPreview,
    parseAutomationTaskOutput,
    scheduleAutomationRefIdBackfill,
} from "../../../automations/utils.js";

const automationKey = (run) =>
    String(run?.automationRefId || run?.automation?.automationId || "");

function describeRun(run) {
    if (!run) return null;
    const parsed = parseAutomationTaskOutput(run);
    const hasHtmlOutput = Boolean(
        run.automation?.htmlOutputPath || parsed.html,
    );
    return {
        taskId: String(run._id),
        status: run.status,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt || null,
        completedAt: run.completedAt || null,
        summary: parsed.summary || run.data?.summary || "",
        tool: run.data?.tool || null,
        hasHtmlOutput,
        hasWidgetHtml: Boolean(
            run.automation?.widgetHtmlOutputPath || parsed.widgetHtml,
        ),
        htmlPreview: hasHtmlOutput
            ? run.automation?.htmlOutputPreview ||
              (parsed.html ? buildHtmlPreview(parsed.html) : "")
            : "",
    };
}

function isReport(run, automation) {
    if (run?.status !== "completed") return false;
    const output = describeRun(run);
    return Boolean(
        output.hasHtmlOutput ||
            (!automation?.producesHtml && output.summary.trim()),
    );
}

export async function loadAutomationContext(blocks, ownerId) {
    const ids = [
        ...new Set(
            blocks
                .filter((block) => block.automationId)
                .map((block) => String(block.automationId)),
        ),
    ];
    const automationsById = new Map();
    const latestRunByAutomationId = new Map();
    const reportByAutomationId = new Map();
    if (!ids.length)
        return {
            automationsById,
            latestRunByAutomationId,
            reportByAutomationId,
        };

    const automations = await Automation.find({
        _id: { $in: ids },
        owner: ownerId,
    }).lean();
    for (const automation of automations)
        automationsById.set(String(automation._id), automation);
    if (!automations.length)
        return {
            automationsById,
            latestRunByAutomationId,
            reportByAutomationId,
        };

    // CSFLE forbids queries into the encrypted automation object. Keep the
    // existing recent-attempt query and resolve saved-report pointers separately.
    const recentRuns = await Task.find({
        owner: ownerId,
        type: AUTOMATION_TASK_TYPE,
    })
        .sort({ createdAt: -1 })
        .limit(Math.max(200, automations.length * 25))
        .lean();
    scheduleAutomationRefIdBackfill(recentRuns);
    for (const run of recentRuns) {
        const key = automationKey(run);
        if (!automationsById.has(key)) continue;
        if (!latestRunByAutomationId.has(key))
            latestRunByAutomationId.set(key, run);
        if (
            !reportByAutomationId.has(key) &&
            isReport(run, automationsById.get(key))
        )
            reportByAutomationId.set(key, run);
    }

    // A saved report may be older than the recent-attempt window. Fetch only
    // the explicit pointers in one owner-scoped query, never another user's run.
    const runsById = new Map(recentRuns.map((run) => [String(run._id), run]));
    const missingIds = [
        ...new Set(
            automations
                .map((a) => a.latestRunTaskId)
                .filter((id) => id && !runsById.has(String(id))),
        ),
    ];
    if (missingIds.length) {
        const savedRuns = await Task.find({
            _id: { $in: missingIds },
            owner: ownerId,
            type: AUTOMATION_TASK_TYPE,
        }).lean();
        for (const run of savedRuns) runsById.set(String(run._id), run);
    }
    for (const automation of automations) {
        const key = String(automation._id);
        const saved = runsById.get(String(automation.latestRunTaskId));
        const recent = reportByAutomationId.get(key);
        if (
            automationKey(saved) === key &&
            isReport(saved, automation) &&
            (!recent || new Date(saved.createdAt) >= new Date(recent.createdAt))
        ) {
            reportByAutomationId.set(key, saved);
        }
    }
    return { automationsById, latestRunByAutomationId, reportByAutomationId };
}

export function enrichAutomationBlock(block, automation, latestRun, report) {
    if (!automation)
        return {
            ...block,
            automation: null,
            automationRun: null,
            automationReport: null,
            automationMissing: true,
        };
    return {
        ...block,
        automation: {
            _id: String(automation._id),
            slug: automation.slug,
            name: automation.name,
            producesHtml: Boolean(automation.producesHtml),
            enabled: Boolean(automation.enabled),
            nextRunAt: automation.nextRunAt || null,
        },
        automationRun: describeRun(latestRun),
        automationReport: describeRun(report),
    };
}
