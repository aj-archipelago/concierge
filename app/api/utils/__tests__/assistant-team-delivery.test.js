/** @jest-environment node */
import { teamDeliverySummary } from "../assistant-teams.mjs";

jest.mock("../../models/task.mjs", () => ({}));
jest.mock("../../models/assistant-message.mjs", () => ({}));
jest.mock("../colleagues.js", () => ({}));

const refs = [{ path: "/workspace/finished report.md" }];

it("rewrites only registered artifacts and preserves surrounding Markdown", () => {
    expect(
        teamDeliverySummary(
            "team",
            "Read [report](  /workspace/finished report.md  ). Keep [other](/workspace/private.md) and [web](https://example.com).",
            refs,
        ),
    ).toBe(
        "Read [report](/api/assistant-teams/team/artifacts/0). Keep [other](/workspace/private.md) and [web](https://example.com).",
    );
});

it("appends missing references and preserves incomplete links", () => {
    expect(teamDeliverySummary("team", "Draft [link](/workspace/", refs)).toBe(
        "Draft [link](/workspace/\n\n- [finished report.md](/api/assistant-teams/team/artifacts/0)",
    );
});

it.each(["](/workspace/".repeat(25000), "](/workspace/(" + " ".repeat(300000)])(
    "handles long incomplete Markdown without backtracking",
    (summary) => {
        expect(teamDeliverySummary("team", summary, [])).toBe(summary);
    },
);
