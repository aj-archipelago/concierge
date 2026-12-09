import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import StudioTranscriptCanvas from "../StudioTranscriptCanvas";
import { LanguageContext } from "../../../../contexts/LanguageProvider";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key, opts) =>
            opts && typeof key === "string"
                ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? ""))
                : key,
    }),
}));

jest.mock("../../../../contexts/LanguageProvider", () => {
    const React = require("react");
    return {
        LanguageContext: React.createContext({
            direction: "ltr",
            language: "en",
        }),
    };
});

const EN_VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
Breaking news from London.

2
00:00:05.000 --> 00:00:09.000
Our correspondent joins us live.`;

const AR_VTT = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
أخبار عاجلة من الدوحة.

2
00:00:05.000 --> 00:00:09.000
ينضم إلينا مراسلنا على الهواء مباشرة.`;

describe("StudioTranscriptCanvas", () => {
    it("highlights active cue, seeks on timestamp click, searches cues, switches to reading & compare views, and saves inline edits", () => {
        const onSeek = jest.fn();
        const onUpdateTrackText = jest.fn();
        const onDeleteTrack = jest.fn();

        render(
            <LanguageContext.Provider
                value={{ direction: "ltr", language: "en" }}
            >
                <StudioTranscriptCanvas
                    transcripts={[
                        { name: "Subtitles", format: "vtt", text: EN_VTT },
                        {
                            name: "Arabic Translation",
                            format: "vtt",
                            text: AR_VTT,
                        },
                    ]}
                    activeIndex={0}
                    currentTime={6}
                    onSeek={onSeek}
                    onUpdateTrackText={onUpdateTrackText}
                    onDeleteTrack={onDeleteTrack}
                    mediaUrl="https://example.com/report.mp4"
                />
            </LanguageContext.Provider>,
        );

        // Active cue at t=6s is index 1
        expect(screen.getByTestId("studio-cue-row-1")).toHaveAttribute(
            "data-active",
            "true",
        );
        expect(screen.getByTestId("studio-cue-row-0")).toHaveAttribute(
            "data-active",
            "false",
        );

        // Clicking timestamp seeks media
        fireEvent.click(screen.getByRole("button", { name: "0:05" }));
        expect(onSeek).toHaveBeenCalledWith(5);

        // Search filters cues live
        const searchInput = screen.getByLabelText("Search transcript");
        fireEvent.change(searchInput, { target: { value: "London" } });
        expect(screen.getByTestId("studio-cue-row-0")).toBeInTheDocument();
        expect(
            screen.queryByTestId("studio-cue-row-1"),
        ).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

        // Inline cue edit
        fireEvent.click(screen.getByText("Breaking news from London."));
        const editor = screen.getByDisplayValue("Breaking news from London.");
        fireEvent.change(editor, {
            target: { value: "Breaking news live from London." },
        });
        fireEvent.keyDown(editor, { key: "Enter" });
        expect(onUpdateTrackText).toHaveBeenCalledWith(
            expect.stringContaining("Breaking news live from London."),
        );

        // Reading view strips timecodes
        fireEvent.click(screen.getByRole("button", { name: "Reading" }));
        expect(screen.getByTestId("studio-reading-view")).toHaveTextContent(
            "Our correspondent joins us live.",
        );

        // Compare view displays both original and translation side by side with clear headers
        fireEvent.click(screen.getByRole("button", { name: "Compare" }));
        const compareView = screen.getByTestId("studio-compare-view");
        expect(compareView).toHaveTextContent("Breaking news from London.");
        expect(compareView).toHaveTextContent("أخبار عاجلة من الدوحة.");
        expect(screen.getByLabelText("Primary track")).toBeInTheDocument();
        expect(screen.getByLabelText("Compare with track")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Swap compared tracks" }),
        ).toBeInTheDocument();

        // Guarded inline delete confirmation (no window.confirm)
        fireEvent.click(screen.getByRole("button", { name: "Delete track" }));
        expect(onDeleteTrack).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(onDeleteTrack).toHaveBeenCalledWith(0);
    });
});
