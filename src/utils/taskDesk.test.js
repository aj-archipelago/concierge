import { automationWorkState, teamWorkState } from "./taskDesk";
test("task states distinguish attention, running, future work and drafts", () => {
    expect(
        automationWorkState({ latestRunStatus: "waiting", enabled: true }),
    ).toBe("needs-you");
    expect(automationWorkState({ latestRunStatus: "in_progress" })).toBe(
        "working",
    );
    expect(
        automationWorkState({
            lastRunAt: "2030-01-01",
            enabled: true,
            schedule: { frequency: "daily" },
            nextRunAt: "2030-01-02",
        }),
    ).toBe("scheduled");
    expect(
        automationWorkState({
            lastRunAt: "2030-01-01",
            enabled: false,
            schedule: { frequency: "manual" },
        }),
    ).toBe("done");
    expect(automationWorkState({ enabled: false })).toBe("drafts");
});
test("team questions and failures require attention", () => {
    expect(
        teamWorkState({
            taskStatus: "waiting",
            assignments: [{ to: "user", status: "pending" }],
        }),
    ).toBe("needs-you");
    expect(teamWorkState({ taskStatus: "completed", state: "completed" })).toBe(
        "done",
    );
    expect(teamWorkState({ taskStatus: "in_progress", assignments: [] })).toBe(
        "working",
    );
});
