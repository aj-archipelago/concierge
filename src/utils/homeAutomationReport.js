// Keep execution state separate from the content displayed on Home. The
// fallback supports an older API response during a rolling web deployment.
export function getAutomationReport(block) {
    if (Object.hasOwn(block || {}, "automationReport")) {
        return block.automationReport;
    }
    return block?.automationRun?.status === "completed"
        ? block.automationRun
        : null;
}

export function getAutomationReportUpdatedAt(block) {
    const report = getAutomationReport(block);
    return (
        report?.completedAt || report?.updatedAt || report?.createdAt || null
    );
}

export function getAutomationRefreshNotice(block) {
    const report = getAutomationReport(block);
    const latest = block?.automationRun;
    if (!report || !latest || report.taskId === latest.taskId) return "";
    if (latest.status === "failed") {
        return "Latest refresh failed. Showing the previous report.";
    }
    if (["cancelled", "abandoned"].includes(latest.status)) {
        return "Latest refresh did not finish. Showing the previous report.";
    }
    if (["pending", "in_progress"].includes(latest.status)) {
        return "Refreshing report. Showing the previous report.";
    }
    return "";
}
