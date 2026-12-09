import React, { useCallback, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import * as amplitude from "@amplitude/analytics-browser";
import TranscribeExperienceShell from "../TranscribeExperienceShell";
import { TRANSCRIBE_EXPERIENCE_STORAGE_KEY } from "../studioUtils";
import { AuthContext } from "../../../../App";

jest.mock("../../../../App", () => {
    const React = require("react");
    return {
        AuthContext: React.createContext({}),
    };
});

jest.mock("../../VideoPage", () => ({
    __esModule: true,
    default: ({ onTryNewExperience }) => (
        <div data-testid="mock-classic-video-page">
            <button type="button" onClick={onTryNewExperience}>
                Try the new experience
            </button>
        </div>
    ),
}));

jest.mock("../TranscribeStudio", () => ({
    __esModule: true,
    default: ({ onSwitchToClassic }) => (
        <div data-testid="mock-transcribe-studio">
            <button type="button" onClick={onSwitchToClassic}>
                Classic view
            </button>
        </div>
    ),
}));

function Wrapper({ initialUserState = {}, updates = [] }) {
    const [userState, setUserState] = useState(initialUserState);
    const update = useCallback(
        (patch) => {
            updates.push(patch);
            setUserState((prev) => ({ ...prev, ...patch }));
        },
        [updates],
    );
    return (
        <AuthContext.Provider
            value={{
                userState,
                debouncedUpdateUserState: update,
                updateUserStateNow: update,
            }}
        >
            <TranscribeExperienceShell />
        </AuthContext.Provider>
    );
}

describe("TranscribeExperienceShell", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.localStorage.clear();
        window.location.search = "";
    });

    afterEach(() => {
        window.location.search = "";
    });

    it("defaults to Classic and toggles cleanly to Transcribe Studio and back while persisting preference", () => {
        const updates = [];
        render(<Wrapper updates={updates} />);

        expect(
            screen.getByTestId("mock-classic-video-page"),
        ).toBeInTheDocument();
        expect(amplitude.track).toHaveBeenCalledWith(
            "Transcribe Experience Viewed",
            { experience: "classic", source: "default" },
        );

        fireEvent.click(
            screen.getByRole("button", { name: "Try the new experience" }),
        );
        expect(
            screen.getByTestId("mock-transcribe-studio"),
        ).toBeInTheDocument();
        expect(
            window.localStorage.getItem(TRANSCRIBE_EXPERIENCE_STORAGE_KEY),
        ).toBe("studio");
        expect(updates).toContainEqual({ transcribeExperience: "studio" });
        expect(amplitude.track).toHaveBeenCalledWith(
            "Transcribe Experience Switched",
            {
                from_experience: "classic",
                to_experience: "studio",
                action: "opt_in",
            },
        );

        fireEvent.click(screen.getByRole("button", { name: "Classic view" }));
        expect(
            screen.getByTestId("mock-classic-video-page"),
        ).toBeInTheDocument();
        expect(
            window.localStorage.getItem(TRANSCRIBE_EXPERIENCE_STORAGE_KEY),
        ).toBe("classic");
        expect(updates).toContainEqual({ transcribeExperience: "classic" });
        expect(amplitude.track).toHaveBeenCalledWith(
            "Transcribe Experience Switched",
            {
                from_experience: "studio",
                to_experience: "classic",
                action: "opt_out",
            },
        );
    });

    it("honors persisted studio preference from userState", () => {
        render(
            <Wrapper initialUserState={{ transcribeExperience: "studio" }} />,
        );
        expect(
            screen.getByTestId("mock-transcribe-studio"),
        ).toBeInTheDocument();
    });

    it("honors ?experience=studio query override", () => {
        window.location.search = "?experience=studio";
        render(<Wrapper />);
        expect(
            screen.getByTestId("mock-transcribe-studio"),
        ).toBeInTheDocument();
    });
});
