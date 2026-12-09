import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { TourProvider } from "../../contexts/TourContext";
import AssistantsWelcome from "./AssistantsWelcome";
import { ASSISTANTS_TOUR_ID } from "../../tours/assistantsTour";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
beforeEach(() => localStorage.clear());

it("offers a tour without interrupting work and retains the guide link", () => {
    const start = jest.fn();
    render(
        <TourProvider>
            <AssistantsWelcome onStart={start} />
        </TourProvider>,
    );
    expect(start).not.toHaveBeenCalled();
    expect(
        screen.getByRole("link", { name: "assistantsTour.guide" }),
    ).toHaveAttribute("href", "/help/guides/using-colleagues");
    fireEvent.click(screen.getByRole("button", { name: "Take a tour" }));
    expect(start).toHaveBeenCalledTimes(1);
});

it("persists dismissal for this account and still welcomes a different account", () => {
    const saved = jest.fn();
    const content = (scope) => (
        <TourProvider storageScope={scope} onCompleteTour={saved}>
            <AssistantsWelcome />
        </TourProvider>
    );
    const view = render(content("alice"));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(saved).toHaveBeenCalledWith(ASSISTANTS_TOUR_ID);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    view.unmount();
    const { rerender } = render(content("alice"));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    rerender(content("bob"));
    expect(screen.getByRole("region")).toBeInTheDocument();
});

it("honors completion saved on another device", () => {
    render(
        <TourProvider completed={{ [ASSISTANTS_TOUR_ID]: true }}>
            <AssistantsWelcome />
        </TourProvider>,
    );
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
});
