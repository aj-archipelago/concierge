import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import AppletCreationStudio from "../AppletCreationStudio";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));

describe("AppletCreationStudio", () => {
    it("renders live milestones, stream toggle, collapsible blueprint, and guarded cancel for apps", () => {
        const onCancel = jest.fn();
        const longPlan =
            "Build an interactive visual synth and dreamboard studio with procedural Canvas light trails, crisp accessible sliders, and saved color palettes across sessions with smooth 60fps animations.";

        render(
            <AppletCreationStudio
                variant="applet"
                prompt="A luminous sound garden"
                stage="generating"
                plan={longPlan}
                streamedCode="<!doctype html><style>body{color:#fff}</style><body><canvas></canvas><script>addEventListener('click',()=>{})</script></body>"
                elapsedSeconds={42}
                onCancel={onCancel}
            />,
        );

        expect(
            screen.getByTestId("applet-creation-studio"),
        ).toBeInTheDocument();
        expect(
            screen.getByText("Crafting live in real time..."),
        ).toBeInTheDocument();
        expect(screen.getByText("A luminous sound garden")).toBeInTheDocument();
        expect(screen.getByText("0:42")).toBeInTheDocument();
        expect(
            screen.getByText("Wiring interactions & live logic"),
        ).toBeInTheDocument();
        expect(screen.getByText("Live build stream")).toBeInTheDocument();

        const toggleBlueprint = screen.getByRole("button", {
            name: "Show full blueprint",
        });
        fireEvent.click(toggleBlueprint);
        expect(
            screen.getByRole("button", { name: "Show less" }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Hide stream" }));
        expect(
            screen.getByRole("button", { name: "Show stream" }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(screen.getByText("Stop this build?")).toBeInTheDocument();
        expect(onCancel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Keep building" }));
        expect(screen.queryByText("Stop this build?")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        fireEvent.click(screen.getByRole("button", { name: "Stop build" }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("tailors labels for custom home page builds", () => {
        render(
            <AppletCreationStudio
                variant="home"
                prompt="A glowing starfield launcher"
                stage="planning"
                streamedCode=""
                elapsedSeconds={5}
            />,
        );

        expect(screen.getByTestId("home-creation-studio")).toBeInTheDocument();
        expect(
            screen.getByText("Imagining your home page..."),
        ).toBeInTheDocument();
        expect(
            screen.getByText("Wiring Concierge portals & interactions"),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: "Cancel" }),
        ).not.toBeInTheDocument();
    });
});
