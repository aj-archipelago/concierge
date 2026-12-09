import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import ChatFileReviewBanner, {
    selectActiveChatFileReviews,
} from "../ChatFileReviewBanner";

const mockUseInbox = jest.fn();
const mockCancelMutate = jest.fn();

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key, fallback) => (typeof fallback === "string" ? fallback : key),
    }),
}));

jest.mock("../../../../app/queries/notifications", () => ({
    useInbox: () => mockUseInbox(),
    useCancelTask: () => ({
        mutate: mockCancelMutate,
        isPending: false,
    }),
}));

describe("ChatFileReviewBanner", () => {
    const originalConfirm = window.confirm;

    beforeEach(() => {
        jest.clearAllMocks();
        window.confirm = jest.fn(() => true);
    });

    afterAll(() => {
        window.confirm = originalConfirm;
    });

    it("selects only active file-review tasks for the matching chat", () => {
        const requests = [
            {
                _id: "review-active",
                inboxKind: "task",
                type: "file-review",
                status: "in_progress",
                invokedFrom: { source: "chat", chatId: "chat-1" },
            },
            {
                _id: "review-completed",
                inboxKind: "task",
                type: "file-review",
                status: "completed",
                invokedFrom: { source: "chat", chatId: "chat-1" },
            },
            {
                _id: "review-other-chat",
                inboxKind: "task",
                type: "file-review",
                status: "in_progress",
                invokedFrom: { source: "chat", chatId: "chat-2" },
            },
            {
                _id: "media-active",
                inboxKind: "task",
                type: "media-generation",
                status: "in_progress",
                invokedFrom: { source: "chat", chatId: "chat-1" },
            },
        ];

        expect(
            selectActiveChatFileReviews(requests, "chat-1").map((t) => t._id),
        ).toEqual(["review-active"]);
    });

    it("renders nothing when no active file-review exists for the chat", () => {
        mockUseInbox.mockReturnValue({ data: { requests: [] } });
        render(<ChatFileReviewBanner chatId="chat-1" />);
        expect(screen.queryByTestId("chat-file-review-banner")).toBeNull();
    });

    it("shows live stage text, section count, percentage, and cancel action", () => {
        mockUseInbox.mockReturnValue({
            data: {
                requests: [
                    {
                        _id: "review-1",
                        inboxKind: "task",
                        type: "file-review",
                        status: "in_progress",
                        statusText: "Reviewing section 4 of 12",
                        progress: 4 / 15,
                        fileReviewProgress: {
                            completedSections: 3,
                            totalSections: 12,
                        },
                        invokedFrom: { source: "chat", chatId: "chat-1" },
                    },
                ],
            },
        });

        render(<ChatFileReviewBanner chatId="chat-1" />);

        expect(screen.getByTestId("chat-file-review-banner")).toBeTruthy();
        expect(screen.getByText("File review")).toBeTruthy();
        expect(screen.getByText("Reviewing section 4 of 12")).toBeTruthy();
        expect(screen.getByText("3/12")).toBeTruthy();
        expect(screen.getByText("27%")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Cancel task" }));
        expect(window.confirm).toHaveBeenCalled();
        expect(mockCancelMutate).toHaveBeenCalledWith("review-1");
    });
});
