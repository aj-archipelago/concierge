import React, { useCallback, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TranscribeStudio from "../TranscribeStudio";
import { AuthContext, ServerContext } from "../../../../App";
import { LanguageContext } from "../../../../contexts/LanguageProvider";

const mockRunTaskMutateAsync = jest.fn();
const mockUseTask = jest.fn(() => ({ data: null }));
const mockMarkAttempted = jest.fn();
const mockSetIsAutoTranscribing = jest.fn();
const mockDispatch = jest.fn();
const mockRouterPush = jest.fn();
const mockSetPageContext = jest.fn();
const mockClearPageContext = jest.fn();

jest.mock("react-redux", () => ({
    useDispatch: () => mockDispatch,
}));

jest.mock("next/navigation", () => ({
    useRouter: () => ({ push: mockRouterPush }),
}));

jest.mock("../../../../contexts/PageContextProvider", () => ({
    usePageContext: () => ({
        setPageContext: mockSetPageContext,
        clearPageContext: mockClearPageContext,
    }),
}));

jest.mock("../../../../App", () => {
    const React = require("react");
    return {
        AuthContext: React.createContext({}),
        ServerContext: React.createContext({}),
    };
});

jest.mock("../../../../contexts/LanguageProvider", () => {
    const React = require("react");
    return {
        LanguageContext: React.createContext({
            direction: "ltr",
            language: "en",
        }),
    };
});

jest.mock("../../../../contexts/AutoTranscribeContext", () => ({
    useAutoTranscribe: () => ({
        attemptedAutoTranscribe: false,
        isAutoTranscribing: false,
        markAttempted: mockMarkAttempted,
        setIsAutoTranscribing: mockSetIsAutoTranscribing,
    }),
}));

jest.mock("../../../../../app/queries/notifications", () => ({
    useRunTask: () => ({ mutateAsync: mockRunTaskMutateAsync }),
    useTask: (id) => mockUseTask(id),
}));

jest.mock("../../../../../app/utils/axios-client", () => ({
    __esModule: true,
    default: {
        get: jest.fn().mockResolvedValue({ data: { requests: [] } }),
    },
}));

jest.mock("../../../../layout/PageHeader", () => ({
    __esModule: true,
    default: ({ title, children }) => (
        <header>
            <h1>{title}</h1>
            <div>{children}</div>
        </header>
    ),
}));

jest.mock("../../../../layout/HeaderControls", () => ({
    HeaderAction: ({ label, onClick }) => (
        <button type="button" onClick={onClick}>
            {label}
        </button>
    ),
}));

jest.mock("../../RealtimeAudioLiveControls", () => ({
    __esModule: true,
    default: () => <div>Live controls</div>,
}));

jest.mock("../../TaxonomySelector", () => ({
    __esModule: true,
    default: () => <div>Taxonomy</div>,
}));

jest.mock("../../AzureVideoTranslate", () => ({
    __esModule: true,
    default: () => <div>Dubbing</div>,
}));

jest.mock("../../VideoInput", () => ({
    __esModule: true,
    default: () => <div>VideoInput</div>,
    checkDuration: jest.fn().mockResolvedValue({ warning: false }),
    checkVideoUrl: jest.fn().mockResolvedValue(true),
    isCloudStorageUrl: jest.fn().mockReturnValue(true),
    isValidUrl: jest.fn().mockReturnValue(true),
}));

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key, opts) =>
            opts && typeof key === "string"
                ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? ""))
                : key,
    }),
}));

function renderStudio({
    initialTranscribe = null,
    onSwitchToClassic = jest.fn(),
} = {}) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    function Harness() {
        const [userState, setUserState] = useState({
            transcribe: initialTranscribe,
        });
        const update = useCallback((patch) => {
            setUserState((prev) => ({ ...prev, ...patch }));
            return Promise.resolve();
        }, []);
        return (
            <QueryClientProvider client={queryClient}>
                <AuthContext.Provider
                    value={{
                        user: { _id: "u1", contextId: "ctx1" },
                        userState,
                        debouncedUpdateUserState: update,
                        updateUserStateNow: update,
                        refetchUserState: jest.fn(),
                    }}
                >
                    <ServerContext.Provider
                        value={{
                            maiTranscribeEnabled: true,
                            transcribeDefaultModelOption: "MAI-Transcribe-2",
                            transcribeAlternateModelOption: "Whisper",
                        }}
                    >
                        <LanguageContext.Provider
                            value={{ direction: "ltr", language: "en" }}
                        >
                            <TranscribeStudio
                                onSwitchToClassic={onSwitchToClassic}
                            />
                        </LanguageContext.Provider>
                    </ServerContext.Provider>
                </AuthContext.Provider>
            </QueryClientProvider>
        );
    }
    return render(<Harness />);
}

describe("TranscribeStudio", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseTask.mockReturnValue({ data: null });
    });

    it("shows the luminous dropstage on empty state and switches back to Classic on click", () => {
        const onSwitchToClassic = jest.fn();
        renderStudio({ onSwitchToClassic });

        expect(
            screen.getByTestId("transcribe-studio-dropstage"),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                "Turn any audio or video into editable text & subtitles",
            ),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Classic view" }));
        expect(onSwitchToClassic).toHaveBeenCalledTimes(1);
    });

    it("renders the dedicated audio stage and synced cues for an audio file, and queues translation cleanly", async () => {
        mockRunTaskMutateAsync.mockResolvedValue({ taskId: "task-tr-1" });

        renderStudio({
            initialTranscribe: {
                url: "https://storage.blob.core.windows.net/c/global/transcriptions/id/podcast.mp3",
                videoInformation: {
                    videoUrl:
                        "https://storage.blob.core.windows.net/c/global/transcriptions/id/podcast.mp3",
                },
                transcripts: [
                    {
                        name: "Subtitles",
                        format: "vtt",
                        text: "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nHello from London.\n",
                    },
                ],
                activeTranscript: 0,
            },
        });

        expect(screen.getByTestId("studio-audio-layout")).toBeInTheDocument();
        expect(screen.getByTestId("studio-audio-stage")).toBeInTheDocument();
        expect(screen.getByRole("slider")).toBeInTheDocument();
        expect(screen.getByText("podcast.mp3")).toBeInTheDocument();
        expect(screen.getByText("Hello from London.")).toBeInTheDocument();

        // Registers full agent visibility & control tools with PageContextProvider
        expect(mockSetPageContext).toHaveBeenCalledWith(
            expect.arrayContaining([
                expect.objectContaining({
                    function: expect.objectContaining({
                        name: "ReplaceInTranscript",
                    }),
                }),
            ]),
            null,
            expect.objectContaining({
                GetTranscriptState: expect.any(Function),
                ReadTranscript: expect.any(Function),
                SearchTranscript: expect.any(Function),
                ReplaceInTranscript: expect.any(Function),
                UpdateTranscriptCues: expect.any(Function),
                ManageTranscriptTrack: expect.any(Function),
            }),
            expect.any(Function),
            "transcribe-studio",
        );

        // Chat with transcript opens the docked sidebar chat & focuses input
        fireEvent.click(screen.getByTestId("studio-chat-button"));
        expect(mockDispatch).toHaveBeenCalledWith(
            expect.objectContaining({
                type: "chat/setChatBoxPosition",
                payload: { position: "docked" },
            }),
        );
        expect(mockDispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: "chat/focusChatInput" }),
        );

        // Open Translate sheet and submit
        fireEvent.click(screen.getByRole("button", { name: "Translate" }));
        const translateDialogButtons = await screen.findAllByRole("button", {
            name: "Translate",
        });
        fireEvent.click(
            translateDialogButtons[translateDialogButtons.length - 1],
        );

        await waitFor(() =>
            expect(mockRunTaskMutateAsync).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: "subtitle-translate",
                    to: "Arabic",
                }),
            ),
        );
        expect(
            await screen.findByTestId("studio-live-progress"),
        ).toBeInTheDocument();
    });

    it("surfaces inline error recovery with alternate model retry when a task fails", async () => {
        mockRunTaskMutateAsync.mockResolvedValue({ taskId: "task-fail-1" });
        mockUseTask.mockImplementation((id) =>
            id === "task-fail-1"
                ? {
                      data: {
                          status: "failed",
                          statusText: "Audio stream could not be decoded",
                      },
                  }
                : { data: null },
        );

        renderStudio();
        const input = screen.getByLabelText("Paste media URL or YouTube link");
        fireEvent.change(input, {
            target: {
                value: "https://storage.blob.core.windows.net/c/test.mp4",
            },
        });
        fireEvent.click(
            screen.getByRole("button", { name: "Transcribe link" }),
        );

        expect(
            await screen.findByTestId("studio-error-recovery"),
        ).toBeInTheDocument();
        expect(
            screen.getByText("Audio stream could not be decoded"),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Try Whisper instead" }),
        ).toBeInTheDocument();
    });

    it("uses the dedicated audio layout for extensionless URLs when mediaKind is audio and video split layout for video", () => {
        const { unmount } = renderStudio({
            initialTranscribe: {
                url: "https://storage.blob.core.windows.net/c/opaque-audio-blob",
                videoInformation: {
                    videoUrl:
                        "https://storage.blob.core.windows.net/c/opaque-audio-blob",
                    mediaKind: "audio",
                    displayName: "field-recording.m4a",
                },
                transcripts: [
                    {
                        name: "Subtitles",
                        format: "vtt",
                        text: "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nField report.\n",
                    },
                ],
                activeTranscript: 0,
            },
        });

        expect(screen.getByTestId("studio-audio-layout")).toBeInTheDocument();
        expect(screen.getByTestId("studio-audio-stage")).toBeInTheDocument();
        expect(
            screen.queryByTestId("studio-video-layout"),
        ).not.toBeInTheDocument();

        unmount();

        renderStudio({
            initialTranscribe: {
                url: "https://storage.blob.core.windows.net/c/interview.mp4",
                videoInformation: {
                    videoUrl:
                        "https://storage.blob.core.windows.net/c/interview.mp4",
                    mediaKind: "video",
                },
                transcripts: [
                    {
                        name: "Subtitles",
                        format: "vtt",
                        text: "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nStudio camera.\n",
                    },
                ],
                activeTranscript: 0,
            },
        });

        expect(screen.getByTestId("studio-video-layout")).toBeInTheDocument();
        expect(
            screen.queryByTestId("studio-audio-layout"),
        ).not.toBeInTheDocument();
        expect(screen.getByTestId("studio-video-stage")).toHaveAttribute(
            "data-expanded",
            "false",
        );

        // Toggle expanded full-width video theater view
        fireEvent.click(screen.getByTestId("studio-video-expand-toggle"));
        expect(screen.getByTestId("studio-video-stage")).toHaveAttribute(
            "data-expanded",
            "true",
        );
        fireEvent.click(screen.getByTestId("studio-video-expand-toggle"));
        expect(screen.getByTestId("studio-video-stage")).toHaveAttribute(
            "data-expanded",
            "false",
        );
    });
});
