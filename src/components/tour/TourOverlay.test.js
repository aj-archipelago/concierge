import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { TourProvider, useTour } from "../../contexts/TourContext";
import { LanguageContext } from "../../contexts/LanguageProvider";
import TourOverlay from "./TourOverlay";
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
const steps = ["First", "Second"].map((title) => ({
    title,
    body: title,
    target: null,
}));
function Launch() {
    const { startTour } = useTour();
    return (
        <button onClick={() => startTour({ id: "test", steps })}>Launch</button>
    );
}
function setup(direction = "ltr") {
    const saved = jest.fn();
    render(
        <TourProvider onCompleteTour={saved}>
            <LanguageContext.Provider value={{ direction }}>
                <Launch />
                <TourOverlay />
            </LanguageContext.Provider>
        </TourProvider>,
    );
    const launch = screen.getByRole("button", { name: "Launch" });
    launch.focus();
    fireEvent.click(launch);
    return { saved, launch };
}
beforeEach(() => localStorage.clear());
it("keeps keyboard focus inside the tour, remembers Skip, and returns focus", () => {
    const { saved, launch } = setup();
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Skip" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(saved).toHaveBeenCalledWith("test");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(launch).toHaveFocus();
});
it("uses Arabic reading direction for keyboard navigation and remembers Escape", () => {
    const { saved } = setup("rtl");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("heading", { name: "Second" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "First" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(saved).toHaveBeenCalledWith("test");
});

it("waits for terms acceptance without consuming the tour or handling its keys", () => {
    const saved = jest.fn();
    const content = (blocked) => (
        <TourProvider onCompleteTour={saved}>
            <Launch />
            <button>Terms acceptance</button>
            <TourOverlay blocked={blocked} />
        </TourProvider>
    );
    const view = render(content(true));
    fireEvent.click(screen.getByRole("button", { name: "Launch" }));
    const accept = screen.getByRole("button", { name: "Terms acceptance" });
    accept.focus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(accept).toHaveFocus();
    expect(saved).not.toHaveBeenCalled();

    view.rerender(content(false));
    expect(screen.getByRole("heading", { name: "First" })).toBeVisible();
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    // Reopening terms also suspends an in-progress tour, without losing place.
    view.rerender(content(true));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    view.rerender(content(false));
    expect(screen.getByRole("heading", { name: "Second" })).toBeVisible();
    expect(saved).not.toHaveBeenCalled();
});
