import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import NotificationsPage from "./NotificationsPage";
import { useInfiniteInbox } from "../queries/notifications";
import { LanguageContext } from "@/src/contexts/LanguageProvider";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("next/navigation", () => ({
    useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("react-intersection-observer", () => ({
    useInView: () => ({ ref: jest.fn(), inView: true }),
}));
jest.mock("../../src/App", () => ({
    AuthContext: require("react").createContext({ user: {} }),
}));
jest.mock("../../src/layout/PageHeader", () => ({
    __esModule: true,
    default: ({ title }) => <h1>{title}</h1>,
}));
jest.mock("../../src/hooks/useColleagues", () => ({
    useColleagues: () => ({ data: [] }),
}));
jest.mock("../queries/jobs", () => ({ useJob: () => ({}) }));
jest.mock("../../src/components/notifications/NotificationButton", () => ({
    StatusIndicator: () => null,
    getStatusColorClass: () => "",
}));
jest.mock(
    "../../src/components/notifications/TeamNotificationItem",
    () => () => null,
);
jest.mock(
    "../../src/components/notifications/AssistantTaskNotificationItem",
    () => () => null,
);
jest.mock(
    "../../src/components/notifications/ColleagueNotificationItem",
    () => ({
        __esModule: true,
        default: ({ notification }) => <p>{notification.metadata.message}</p>,
        resolveNotificationCompanion: () => undefined,
    }),
);
jest.mock("../queries/notifications", () => ({
    useInfiniteInbox: jest.fn(),
    useDeleteInboxItem: () => ({}),
    useMarkNotificationsRead: () => ({}),
    useCancelTask: () => ({}),
    useDeleteOldTasks: () => ({}),
    useDismissInboxItem: () => ({}),
}));

const refetch = jest.fn();
const fetchNextPage = jest.fn();
beforeEach(() => {
    jest.clearAllMocks();
    useInfiniteInbox.mockReturnValue({
        status: "error",
        isError: true,
        hasNextPage: true,
        refetch,
        fetchNextPage,
    });
});

it("shows a retry action instead of an empty inbox and stops failed pagination", () => {
    render(<NotificationsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
        "notifications.loadError",
    );
    expect(screen.queryByText("No notifications")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(fetchNextPage).not.toHaveBeenCalled();
});

it("keeps previous rows visible during a failed refresh and tolerates stale malformed pages", () => {
    useInfiniteInbox.mockReturnValue({
        status: "error",
        isError: true,
        refetch,
        fetchNextPage,
        data: {
            pages: [
                { error: "old cached response" },
                {
                    requests: [
                        null,
                        {
                            _id: "1",
                            type: "colleague-message",
                            metadata: { message: "Saved notification" },
                        },
                    ],
                },
            ],
        },
    });
    render(
        <LanguageContext.Provider value={{ direction: "rtl" }}>
            <NotificationsPage />
        </LanguageContext.Provider>,
    );
    expect(screen.getByText("Saved notification")).toBeVisible();
});

it("disables retry while fetching without hiding saved notifications", () => {
    useInfiniteInbox.mockReturnValue({
        status: "error",
        isError: true,
        isFetching: true,
        refetch,
        fetchNextPage,
    });
    render(<NotificationsPage />);
    expect(
        screen.getByRole("button", { name: "bootstrap.retrying" }),
    ).toBeDisabled();
});
