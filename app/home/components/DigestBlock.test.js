import { useTask } from "../../queries/notifications";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import DigestBlock from "./DigestBlock";
import { convertMessageToMarkdown } from "../../../src/components/chat/ChatMessage";

jest.mock("next/navigation", () => ({
    __esModule: true,
    useRouter: () => ({
        push: jest.fn(),
    }),
}));

jest.mock("@tanstack/react-query", () => ({
    __esModule: true,
    useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));

jest.mock("react-i18next", () => ({
    __esModule: true,
    useTranslation: () => ({
        t: (key, values) => values?.defaultValue || key,
    }),
}));

jest.mock("react-time-ago", () => ({
    __esModule: true,
    default: ({ date }) => (
        <time data-testid="report-time" dateTime={date.toISOString()}>
            just now
        </time>
    ),
}));

jest.mock("../../../src/contexts/LanguageProvider", () => {
    const React = require("react");
    return {
        __esModule: true,
        LanguageContext: React.createContext({ language: "en" }),
    };
});

jest.mock("../../../src/components/chat/ChatMessage", () => ({
    __esModule: true,
    convertMessageToMarkdown: jest.fn(({ payload }) => <div>{payload}</div>),
}));

jest.mock("../../../src/components/automations/AutomationHtmlFrame", () => ({
    __esModule: true,
    default: ({ automationId, taskId, variant }) => (
        <div
            data-testid="automation-html-frame"
            data-automation-id={automationId}
            data-task-id={taskId}
            data-variant={variant || "full"}
        />
    ),
}));

jest.mock("../../components/loader", () => ({
    __esModule: true,
    default: () => <div data-testid="loader" />,
}));

jest.mock("../../queries/chats", () => ({
    __esModule: true,
    useAddChat: () => ({
        mutateAsync: jest.fn(),
    }),
}));

jest.mock("../../queries/digest", () => ({
    __esModule: true,
    useRegenerateDigestBlock: () => ({
        isPending: false,
        mutate: jest.fn(),
    }),
}));

jest.mock("../../queries/notifications", () => ({
    __esModule: true,
    useTask: jest.fn(() => ({ data: null })),
}));

describe("DigestBlock", () => {
    it("names failed automation cards even when the saved title is empty", () => {
        render(
            <DigestBlock
                block={{
                    _id: "block",
                    title: "",
                    automationId: "automation",
                    automation: {
                        _id: "automation",
                        name: "AI morning brief",
                        enabled: true,
                    },
                    automationRun: { status: "failed" },
                }}
            />,
        );
        expect(
            screen.getByRole("heading", { name: "AI morning brief" }),
        ).toBeInTheDocument();
    });

    it("passes automation sources through to the Markdown renderer", () => {
        const tool = JSON.stringify({
            citations: [{ searchResultId: "id", url: "https://example.com" }],
        });
        render(
            <DigestBlock
                block={{
                    _id: "block",
                    title: "Report",
                    automationId: "auto",
                    automationRun: {
                        taskId: "run",
                        status: "completed",
                        summary: "Claim :cd_source[id]",
                        tool,
                    },
                }}
            />,
        );
        expect(convertMessageToMarkdown).toHaveBeenCalledWith({
            payload: "Claim :cd_source[id]",
            tool,
        });
    });
    it("renders report widgets with dashboard card chrome", () => {
        render(
            <DigestBlock
                block={{
                    _id: "digest-1",
                    title: "Daily Digest",
                    prompt: "Summarize",
                    content: JSON.stringify({ payload: "Digest body" }),
                    updatedAt: "2026-06-16T00:00:00.000Z",
                }}
            />,
        );

        expect(screen.getByTestId("home-digest-block")).toHaveClass(
            "rounded-2xl",
            "flex",
            "flex-col",
        );
    });

    it("opens prompt digest content from the fullscreen button", () => {
        render(
            <DigestBlock
                block={{
                    _id: "digest-1",
                    title: "Daily Digest",
                    prompt: "Summarize",
                    content: JSON.stringify({ payload: "Digest body" }),
                    updatedAt: "2026-06-16T00:00:00.000Z",
                }}
            />,
        );

        fireEvent.click(screen.getByTitle("Open report"));

        const dialog = screen.getByRole("dialog", { name: "Daily Digest" });
        expect(dialog).toBeInTheDocument();
        expect(within(dialog).getByText("Digest body")).toBeInTheDocument();
    });

    it("opens automation HTML output from the fullscreen button with automationId fallback", () => {
        render(
            <DigestBlock
                block={{
                    _id: "automation-block-1",
                    title: "Nightly Automation",
                    automationId: "automation-1",
                    automationRun: {
                        _id: "run-1",
                        taskId: "task-1",
                        status: "completed",
                        hasHtmlOutput: true,
                        completedAt: "2026-06-16T00:00:00.000Z",
                    },
                }}
            />,
        );

        fireEvent.click(screen.getByTitle("Open report"));

        const dialog = screen.getByRole("dialog", {
            name: "Nightly Automation",
        });
        expect(dialog).toBeInTheDocument();
        expect(
            within(dialog).getByTestId("automation-html-frame"),
        ).toHaveAttribute("data-automation-id", "automation-1");
        expect(
            within(dialog).getByTestId("automation-html-frame"),
        ).toHaveAttribute("data-variant", "full");
    });

    it("renders the compact widget HTML in the home tile", () => {
        render(
            <DigestBlock
                block={{
                    _id: "automation-block-1",
                    title: "Nightly Automation",
                    automationId: "automation-1",
                    automationRun: {
                        _id: "run-1",
                        taskId: "task-1",
                        status: "completed",
                        hasHtmlOutput: true,
                        completedAt: "2026-06-16T00:00:00.000Z",
                    },
                }}
            />,
        );

        const frames = screen.getAllByTestId("automation-html-frame");
        expect(frames[0]).toHaveAttribute("data-variant", "widget");
    });
});

const savedReport = {
    taskId: "good-report",
    status: "completed",
    hasHtmlOutput: true,
    createdAt: "2026-09-25T12:00:00.000Z",
    updatedAt: "2026-09-25T12:02:00.000Z",
};
const reportBlock = {
    _id: "report-block",
    title: "Newswire",
    automationId: "automation",
    automation: { _id: "automation", enabled: true },
    automationRun: savedReport,
    automationReport: savedReport,
};

test("a failed refresh keeps the saved widget, timestamp, and fullscreen report", () => {
    const { rerender } = render(<DigestBlock block={reportBlock} />);
    expect(screen.getByTestId("automation-html-frame")).toHaveAttribute(
        "data-task-id",
        "good-report",
    );
    const failedBlock = {
        ...reportBlock,
        automationRun: {
            taskId: "failed-attempt",
            status: "failed",
            createdAt: "2026-09-25T13:00:00Z",
        },
    };
    rerender(<DigestBlock block={failedBlock} />);
    expect(screen.getByRole("status")).toHaveTextContent(
        "Latest refresh failed. Showing the previous report.",
    );
    expect(screen.getByTestId("automation-html-frame")).toHaveAttribute(
        "data-task-id",
        "good-report",
    );
    expect(screen.queryByTestId("report-time")).toHaveAttribute(
        "datetime",
        savedReport.updatedAt,
    );
    fireEvent.click(screen.getByTitle("Open report"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("automation-html-frame")).toHaveAttribute(
        "data-task-id",
        "good-report",
    );
    expect(within(dialog).getByTestId("automation-html-frame")).toHaveAttribute(
        "data-variant",
        "full",
    );
});

test.each(["pending", "in_progress", "cancelled", "abandoned"])(
    "a newer %s attempt does not hide the saved report",
    (status) => {
        render(
            <DigestBlock
                block={{
                    ...reportBlock,
                    automationRun: { taskId: "new-attempt", status },
                }}
            />,
        );
        expect(screen.getByTestId("automation-html-frame")).toHaveAttribute(
            "data-task-id",
            "good-report",
        );
        expect(screen.getByRole("status")).toHaveTextContent(
            "Showing the previous report.",
        );
    },
);

test("a first failure displays its error without a false Updated timestamp", () => {
    render(
        <DigestBlock
            block={{
                ...reportBlock,
                automationReport: null,
                automationRun: {
                    taskId: "first",
                    status: "failed",
                    createdAt: "2026-09-25T13:00:00Z",
                },
            }}
        />,
    );
    expect(screen.getByText("Last run failed.")).toBeInTheDocument();
    expect(
        screen.queryByTestId("automation-html-frame"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("report-time")).toBeNull();
});

test("opens a saved report outside the recent attempt window", () => {
    render(<DigestBlock block={{ ...reportBlock, automationRun: null }} />);
    fireEvent.click(screen.getByTitle("Open report"));
    expect(
        within(screen.getByRole("dialog")).getByTestId("automation-html-frame"),
    ).toHaveAttribute("data-task-id", "good-report");
});

test("a failed prompt refresh labels retained content without changing its last successful date", () => {
    useTask.mockReturnValue({
        data: { status: "failed", error: "Connection lost" },
    });
    try {
        const savedAt = "2026-11-05T10:00:00.000Z";
        render(
            <DigestBlock
                block={{
                    _id: "prompt-retained",
                    title: "Daily digest",
                    type: "prompt",
                    taskId: "failed-refresh",
                    updatedAt: savedAt,
                    content: JSON.stringify({ payload: "Saved digest" }),
                }}
            />,
        );
        expect(
            screen.getByText(
                "Latest refresh failed. Showing the previous report.",
            ),
        ).toBeInTheDocument();
        expect(screen.getByText("Saved digest")).toBeInTheDocument();
        expect(screen.getByTestId("report-time")).toHaveAttribute(
            "dateTime",
            savedAt,
        );
    } finally {
        useTask.mockReturnValue({ data: null });
    }
});
