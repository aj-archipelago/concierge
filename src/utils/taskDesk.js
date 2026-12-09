import { teamState } from "./assistantTeamStatus";
export const TASK_FILTERS = [
    "all",
    "needs-you",
    "working",
    "scheduled",
    "done",
    "drafts",
];
export function automationWorkState(task) {
    if (
        task.watchError ||
        ["failed", "abandoned", "waiting"].includes(task.latestRunStatus)
    )
        return "needs-you";
    if (["pending", "in_progress"].includes(task.latestRunStatus))
        return "working";
    if (
        task.enabled &&
        task.schedule?.frequency !== "manual" &&
        (task.nextRunAt || task.schedule?.frequency === "files")
    )
        return "scheduled";
    if (
        task.lastRunAt ||
        ["completed", "cancelled"].includes(task.latestRunStatus)
    )
        return "done";
    return "drafts";
}
export function teamWorkState(team) {
    const state = teamState(team);
    if (
        [
            "needs_answer",
            "failed",
            "abandoned",
            "unconfirmed",
            "interrupted",
        ].includes(state)
    )
        return "needs-you";
    if (["completed", "cancelled"].includes(state)) return "done";
    return "working";
}
export function assistantLabel(assistant, t) {
    if (!assistant) return t("taskDesk.yourAssistant");
    const detail =
        assistant.kind === "personal"
            ? t("taskDesk.yourAssistant")
            : assistant.description ||
              (assistant.isOwner === false
                  ? t("colleagues.sharedLabel")
                  : t("taskDesk.specialist"));
    return `${assistant.name} · ${detail}${assistant.kind === "personal" ? "" : ` · ${assistant.id.slice(-4)}`}`;
}
