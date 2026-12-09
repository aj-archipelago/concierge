/* eslint-disable testing-library/no-node-access -- Hydration must preserve the actual composer DOM. */
import React from "react";
import { renderToString } from "react-dom/server.node";
import { hydrateRoot } from "react-dom/client";
import {
    render,
    screen,
    fireEvent,
    act,
    waitFor,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import MessageInput from "./MessageInput";
import { AuthContext } from "../../App";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import fileUploadReducer from "../../stores/fileUploadSlice";
import { ApolloClient, InMemoryCache, ApolloProvider } from "@apollo/client";
import userEvent from "@testing-library/user-event";

const mockRouterPush = jest.fn();
jest.mock("next/navigation", () => ({
    __esModule: true,
    useRouter: () => ({
        push: mockRouterPush,
        prefetch: jest.fn(),
        replace: jest.fn(),
    }),
}));

// Mock i18n.js first to avoid initialization issues
jest.mock("../../i18n", () => ({
    __esModule: true,
    default: {
        language: "en",
        changeLanguage: jest.fn(),
    },
}));

// Mock react-i18next
jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key) => key,
        i18n: {
            language: "en",
        },
    }),
    initReactI18next: {
        type: "3rdParty",
        init: () => {},
    },
}));

// Mock the @uidotdev/usehooks module
jest.mock("@uidotdev/usehooks", () => ({
    useDebounce: (value) => value,
}));

// Mock the config module
jest.mock("config", () => ({
    default: {
        chat: {
            botName: "Test Bot",
        },
    },
}));

// Directly mock Tos.js since it's importing config which leads to taxonomySets
jest.mock("../../components/Tos", () => ({
    __esModule: true,
    default: () => <div>Mock Tos</div>,
}));

// Mock the Layout component to avoid the require.context in Sidebar
jest.mock("../../layout/Layout", () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>,
}));

// Mock i18next-browser-languagedetector
jest.mock("i18next-browser-languagedetector", () => ({
    __esModule: true,
    default: {
        type: "languageDetector",
        init: () => {},
    },
}));

let mockCompletedUploads = [];

// Mock the DynamicFileUploader component
jest.mock(
    "./FileUploader",
    () => {
        const MockFileUploader = ({
            addUrl,
            files,
            setFiles,
            setIsUploadingMedia,
        }) => (
            <div data-testid="fileuploader-mock">
                <button
                    type="button"
                    data-testid="start-upload-button"
                    onClick={() => {
                        setFiles([{ id: "upload", filename: "first.pdf" }]);
                        setIsUploadingMedia(true);
                    }}
                >
                    Start upload
                </button>
                <button
                    type="button"
                    data-testid="complete-uploads-button"
                    onClick={() => {
                        mockCompletedUploads.forEach(addUrl);
                        setIsUploadingMedia(false);
                    }}
                >
                    Complete uploads
                </button>
                <button
                    data-testid="add-url-button"
                    onClick={() =>
                        addUrl({
                            url: "https://example.com/doc.pdf",
                            type: "application/pdf",
                        })
                    }
                >
                    Add File URL
                </button>
                {files &&
                    files.map((file, index) => (
                        <div key={index} data-testid={`file-${index}`}>
                            {file.source?.name || file.filename || file.name}
                        </div>
                    ))}
            </div>
        );
        return MockFileUploader;
    },
    { virtual: true },
);

// Mock the dynamic import to properly return the component
jest.mock("next/dynamic", () => () => {
    const MockComponent = (props) => {
        const DynamicComponent = require("./FileUploader");
        return <DynamicComponent {...props} />;
    };
    MockComponent.displayName = "DynamicFileUploader";
    return MockComponent;
});

// Mock the required hooks
const mockUseGetActiveChatId = jest.fn(() => "test-chat-id");
jest.mock("../../../app/queries/chats", () => ({
    useGetActiveChat: () => ({
        data: { _id: "test-chat-id" },
    }),
    useGetActiveChatId: () => mockUseGetActiveChatId(),
}));

// Mock the required icons
jest.mock("lucide-react", () => ({
    Send: () => (
        <div data-testid="send-button" aria-label="send">
            Send Icon
        </div>
    ),
    Paperclip: (props) => (
        <div
            data-testid="file-plus-icon"
            aria-label="file-upload"
            className={props.className}
        >
            Paperclip Icon
        </div>
    ),
    XCircle: () => (
        <div data-testid="close-button" aria-label="close">
            Close Icon
        </div>
    ),
    StopCircle: () => (
        <div data-testid="stop-button" aria-label="stop">
            Stop Icon
        </div>
    ),
    Copy: () => (
        <div data-testid="copy-icon" aria-label="copy">
            Copy Icon
        </div>
    ),
    Mic: () => null,
    MicOff: () => null,
}));

// Mock the graphql queries
jest.mock("../../graphql", () => ({
    QUERIES: {
        SYS_ENTITY_AGENT: "SYS_ENTITY_AGENT",
    },
}));

// Mock the mediaUtils
jest.mock("../../utils/mediaUtils", () => ({
    getFilename: jest.fn(),
    isSupportedFileUrl: jest.fn(),
    isImageUrl: jest.fn((value) =>
        /\.(png|jpe?g|gif|webp)$/i.test(value || ""),
    ),
    generateFilenameFromMimeType: jest.fn(
        (file) =>
            file?.name || `pasted-file.${file?.type?.split("/")[1] || "bin"}`,
    ),
}));

// Mock the components that use ESM modules
jest.mock("../chat/ChatMessage", () => ({
    __esModule: true,
    default: () => <div>Mock Chat Message</div>,
}));

jest.mock("../chat/MessageList", () => ({
    __esModule: true,
    default: () => <div>Mock Message List</div>,
}));

jest.mock("../chat/ChatMessages", () => ({
    __esModule: true,
    default: () => <div>Mock Chat Messages</div>,
}));

jest.mock("../chat/ChatContent", () => ({
    __esModule: true,
    default: () => <div>Mock Chat Content</div>,
}));

jest.mock("../chat/ChatBox", () => ({
    __esModule: true,
    default: () => <div>Mock Chat Box</div>,
}));

// Helper to create a more complete mock ClipboardData object
const createMockClipboardData = ({ plain = "", html = "", items = [] }) => ({
    items: items,
    getData: jest.fn((type) => {
        if (type === "text/plain") {
            return plain;
        }
        if (type === "text/html") {
            return html;
        }
        // According to MDN, getData returns an empty string if the requested type is not found.
        return "";
    }),
    types: Array.from(new Set(items.map((item) => item.type).filter(Boolean))),
});

describe("MessageInput", () => {
    beforeEach(() => {
        mockRouterPush.mockClear();
    });

    const mockOnSend = jest.fn().mockImplementation(() => {
        // Mock implementation that doesn't trigger state updates
        return Promise.resolve();
    });
    const mockOnStopStreaming = jest.fn();
    const mockDebouncedUpdateUserState = jest.fn();
    const mockUser = {
        contextId: "test-context-id",
        aiName: "Test AI",
        agentModel: "oai-gpt51",
        aiMemorySelfModify: false,
    };

    // Create a mock store
    const store = configureStore({
        reducer: {
            fileUpload: fileUploadReducer,
        },
    });

    // Create a mock Apollo Client
    const client = new ApolloClient({
        cache: new InMemoryCache(),
        defaultOptions: {
            watchQuery: {
                fetchPolicy: "no-cache",
            },
            query: {
                fetchPolicy: "no-cache",
            },
        },
    });

    const renderMessageInput = (props = {}) => {
        return render(
            <ApolloProvider client={client}>
                <Provider store={store}>
                    <AuthContext.Provider
                        value={{
                            user: mockUser,
                            userState: {},
                            debouncedUpdateUserState:
                                mockDebouncedUpdateUserState,
                        }}
                    >
                        <MessageInput
                            onSend={mockOnSend}
                            loading={false}
                            enableRag={true}
                            placeholder="Send a message"
                            viewingReadOnlyChat={false}
                            isStreaming={false}
                            onStopStreaming={mockOnStopStreaming}
                            {...props}
                        />
                    </AuthContext.Provider>
                </Provider>
            </ApolloProvider>,
        );
    };

    // Some MessageInput behaviors rely on the parent toggling `loading` while a send is in-flight.
    // In production, `onSend` typically triggers a request and `loading` flips true->false,
    // which also resets MessageInput's internal "send lock" (isSendingRef).
    const renderMessageInputWithLoadingHarness = (props = {}) => {
        function Harness() {
            const [loading, setLoading] = React.useState(false);

            const handleSend = (message) => {
                mockOnSend(message);
                // Toggle loading true -> false (in a microtask) to mimic real send lifecycle
                setLoading(true);
                Promise.resolve().then(() => setLoading(false));
            };

            return (
                <MessageInput
                    onSend={handleSend}
                    loading={loading}
                    enableRag={true}
                    placeholder="Send a message"
                    viewingReadOnlyChat={false}
                    isStreaming={false}
                    onStopStreaming={mockOnStopStreaming}
                    {...props}
                />
            );
        }

        return render(
            <ApolloProvider client={client}>
                <Provider store={store}>
                    <AuthContext.Provider
                        value={{
                            user: mockUser,
                            userState: {},
                            debouncedUpdateUserState:
                                mockDebouncedUpdateUserState,
                        }}
                    >
                        <Harness />
                    </AuthContext.Provider>
                </Provider>
            </ApolloProvider>,
        );
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockDebouncedUpdateUserState.mockClear();
        window.localStorage.clear();
    });

    afterAll(async () => {
        // Clean up Apollo client to prevent open handles
        await client.clearStore();
        client.stop();
    });

    it("hydrates without replacing the composer when speech recognition exists only in the browser", async () => {
        const originalSpeech = window.SpeechRecognition;
        const originalWebkitSpeech = window.webkitSpeechRecognition;
        const tree = <MessageInput onSend={mockOnSend} chatId="test-chat-id" />;
        delete window.SpeechRecognition;
        delete window.webkitSpeechRecognition;
        const container = document.createElement("div");
        container.innerHTML = renderToString(tree);
        document.body.append(container);
        const textarea = container.querySelector("textarea");
        expect(container.querySelector('[title="Voice input"]')).toBeNull();
        window.webkitSpeechRecognition = jest.fn();
        const onRecoverableError = jest.fn();
        let root;
        try {
            await act(async () => {
                root = hydrateRoot(container, tree, { onRecoverableError });
            });
            expect(onRecoverableError).not.toHaveBeenCalled();
            expect(container.querySelector("textarea")).toBe(textarea);
            expect(
                container.querySelector('[title="Voice input"]'),
            ).not.toBeNull();
        } finally {
            await act(async () => root?.unmount());
            container.remove();
            if (originalSpeech === undefined) delete window.SpeechRecognition;
            else window.SpeechRecognition = originalSpeech;
            if (originalWebkitSpeech === undefined)
                delete window.webkitSpeechRecognition;
            else window.webkitSpeechRecognition = originalWebkitSpeech;
        }
    });

    describe("Chat input state persistence", () => {
        it("should store draft in localStorage when input changes", () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");

            fireEvent.change(input, { target: { value: "Test message" } });

            expect(
                JSON.parse(window.localStorage.getItem("chat_input_drafts_v1")),
            ).toEqual({
                "test-chat-id": "Test message",
            });
        });

        it("should initialize input value from localStorage", () => {
            const savedInput = "Saved message";
            window.localStorage.setItem(
                "chat_input_drafts_v1",
                JSON.stringify({
                    "test-chat-id": savedInput,
                }),
            );
            render(
                <ApolloProvider client={client}>
                    <Provider store={store}>
                        <AuthContext.Provider
                            value={{
                                user: mockUser,
                                userState: {},
                                debouncedUpdateUserState:
                                    mockDebouncedUpdateUserState,
                            }}
                        >
                            <MessageInput
                                onSend={mockOnSend}
                                loading={false}
                                enableRag={true}
                                placeholder="Send a message"
                                viewingReadOnlyChat={false}
                                isStreaming={false}
                                onStopStreaming={mockOnStopStreaming}
                            />
                        </AuthContext.Provider>
                    </Provider>
                </ApolloProvider>,
            );

            const input = screen.getByPlaceholderText("Send a message");
            expect(input.value).toBe(savedInput);
        });
    });

    describe("Pasting functionality", () => {
        it("should handle text paste via default", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const pastedText = "Pasted text";

            const clipboardData = createMockClipboardData({
                plain: pastedText,
                items: [
                    {
                        kind: "string",
                        type: "text/plain",
                        getAsString: (callback) => callback(pastedText),
                    },
                ],
            });

            await userEvent.paste(input, pastedText, { clipboardData });

            expect(spy).not.toHaveBeenCalled();
            expect(input.value).toBe("Pasted text");
            spy.mockRestore();
        });

        it("should process image paste by showing FileUploader and preparing for upload and calling preventDefault", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const mockFile = new File(["test-image-data"], "test.png", {
                type: "image/png",
            });
            const spy = jest.spyOn(Event.prototype, "preventDefault");

            const clipboardData = createMockClipboardData({
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => mockFile,
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData }); // Text to paste is "" as default is prevented

            expect(spy).toHaveBeenCalled();
            spy.mockRestore();

            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(
                await screen.findByTestId("close-button"),
            ).toBeInTheDocument();
        });

        it("should handle mixed content paste by processing text via default", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const pastedText = "Test pasted text";
            const mockFile = new File(["test-image-data"], "test.png", {
                type: "image/png",
            });
            const spy = jest.spyOn(Event.prototype, "preventDefault");

            const clipboardData = createMockClipboardData({
                plain: pastedText,
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => mockFile,
                    },
                    {
                        kind: "string",
                        type: "text/plain",
                        getAsString: (callback) => callback(pastedText),
                    },
                ],
            });

            fireEvent.change(input, { target: { value: "Initial text" } });
            await userEvent.paste(input, pastedText, { clipboardData });

            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
            expect(input.value).toBe("Initial textTest pasted text");
            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(
                await screen.findByTestId("close-button"),
            ).toBeInTheDocument();
        });

        it("should handle mixed content paste by appending text", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            fireEvent.change(input, { target: { value: "Initial text " } });
            const pastedText = "Pasted text.";
            const pastedHtml = '<body><img src="test.png"> Text</body>';
            const spy = jest.spyOn(Event.prototype, "preventDefault");

            const clipboardData = createMockClipboardData({
                plain: pastedText,
                html: pastedHtml,
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () =>
                            new File(["image data"], "test.png", {
                                type: "image/png",
                            }),
                    },
                    {
                        kind: "string",
                        type: "text/plain",
                        getAsString: (callback) => callback(pastedText),
                    },
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(pastedHtml),
                    },
                ],
            });

            await userEvent.paste(input, pastedText, { clipboardData });

            expect(input.value).toBe("Initial text Pasted text.");
            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(
                await screen.findByTestId("close-button"),
            ).toBeInTheDocument();
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });

        it("should handle HTML image paste from Slack", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const htmlContent =
                '<body><img src="data:image/png;base64,test"> Text</body>';
            const plainTextContent = " Text";

            global.fetch = jest.fn().mockImplementation(() =>
                Promise.resolve({
                    ok: true,
                    blob: () =>
                        Promise.resolve(
                            new Blob(["test"], { type: "image/png" }),
                        ),
                }),
            );

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                plain: plainTextContent,
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                ],
            });
            // Simulating that " Text" is what the browser would paste if not prevented
            await userEvent.paste(input, plainTextContent, { clipboardData });

            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
            expect(input.value).toBe(plainTextContent);
            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(global.fetch).toHaveBeenCalledWith(
                "data:image/png;base64,test",
            );
        });

        it("should handle HTML image paste with mixed content", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const htmlContent =
                '<body><img src="data:image/png;base64,test"> Text</body>';
            const plainTextContent = "Pasted text";

            global.fetch = jest.fn().mockImplementation(() =>
                Promise.resolve({
                    ok: true,
                    blob: () =>
                        Promise.resolve(
                            new Blob(["test"], { type: "image/png" }),
                        ),
                }),
            );

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                plain: plainTextContent,
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                    {
                        kind: "string",
                        type: "text/plain",
                        getAsString: (callback) => callback(plainTextContent),
                    },
                ],
            });

            await userEvent.paste(input, plainTextContent, { clipboardData });
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
            expect(input.value).toBe(plainTextContent);
            expect(screen.getByTestId("fileuploader-mock")).toBeInTheDocument();
            expect(global.fetch).toHaveBeenCalledWith(
                "data:image/png;base64,test",
            );
        });

        it("should handle HTML content without images", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const htmlContent = "<body><p>Some HTML content</p></body>";
            const plainTextContent = "Some HTML content";

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                plain: plainTextContent,
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                ],
            });

            await userEvent.paste(input, plainTextContent, { clipboardData });
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
            expect(input.value).toBe(plainTextContent);
            expect(
                screen.queryByTestId("fileuploader-mock"),
            ).not.toBeInTheDocument();
        });

        it("should handle HTML with a remote image URL that fails to fetch", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const htmlContent =
                '<img src="https://example.com/nonexistent.jpg">';
            const originalFetch = global.fetch;
            global.fetch = jest.fn(() =>
                Promise.resolve({ ok: false, status: 404 }),
            );

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                plain: "",
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData }); // Text to paste is "" as default is prevented
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            expect(
                screen.queryByTestId("fileuploader-mock"),
            ).not.toBeInTheDocument();
            expect(input.value).toBe("");
            expect(spy).toHaveBeenCalled();
            spy.mockRestore();
            global.fetch = originalFetch;
        });

        it("should handle HTML with a remote image URL (successful fetch) and NO other text", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const htmlContent = '<img src="https://example.com/image.jpg">';
            const originalFetch = global.fetch;
            global.fetch = jest.fn(() =>
                Promise.resolve({
                    ok: true,
                    blob: () =>
                        Promise.resolve(
                            new Blob(["fake-image-data"], {
                                type: "image/jpeg",
                            }),
                        ),
                }),
            );

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                plain: "",
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData }); // Text to paste is "" as default is prevented
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(
                await screen.findByTestId("close-button"),
            ).toBeInTheDocument();
            expect(input.value).toBe("");
            expect(spy).toHaveBeenCalled();
            spy.mockRestore();
            global.fetch = originalFetch;
        });

        it("should queue pasted files regardless of client-side MIME type", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            const spy = jest.spyOn(Event.prototype, "preventDefault");
            const mockZipFile = new File(["zipcontent"], "archive.zip", {
                type: "application/zip",
            });

            const clipboardData = createMockClipboardData({
                items: [
                    {
                        kind: "file",
                        type: "application/zip",
                        getAsFile: () => mockZipFile,
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData });
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            expect(
                await screen.findByTestId("fileuploader-mock"),
            ).toBeInTheDocument();
            expect(await screen.findByTestId("file-0")).toHaveTextContent(
                "archive.zip",
            );
            expect(input.value).toBe("");
            expect(spy).toHaveBeenCalled();
            spy.mockRestore();
        });
    });

    describe("Form submission", () => {
        it("should submit form with text input", async () => {
            renderMessageInput({ isStreaming: false });
            const input = screen.getByPlaceholderText("Send a message");
            const submitButton = screen.getByTestId("send-button");

            fireEvent.change(input, { target: { value: "Test message" } });

            fireEvent.click(submitButton);

            await waitFor(() => {
                expect(mockOnSend).toHaveBeenCalledWith([
                    JSON.stringify({ type: "text", text: "Test message" }),
                ]);
            });
        });

        it("should not submit when loading", () => {
            renderMessageInput({ loading: true, isStreaming: false });
            const input = screen.getByPlaceholderText("Send a message");
            const stopButton = screen.getByRole("button", { name: /stop/i });

            fireEvent.change(input, { target: { value: "Test message" } });
            fireEvent.click(stopButton); // Click stop, but onSend should not be called

            expect(mockOnSend).not.toHaveBeenCalled();
        });

        it("should not submit when input is empty", () => {
            renderMessageInput();
            const submitButton = screen.getByTestId("send-button");

            fireEvent.click(submitButton);

            expect(mockOnSend).not.toHaveBeenCalled();
        });

        it("should handle Enter key submission", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");

            fireEvent.change(input, { target: { value: "Test message" } });

            fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

            await waitFor(() => {
                expect(mockOnSend).toHaveBeenCalledWith([
                    JSON.stringify({ type: "text", text: "Test message" }),
                ]);
            });
            expect(input.value).toBe("");
        });

        it("should not submit on Enter when loading", () => {
            renderMessageInput({ loading: true });
            const input = screen.getByPlaceholderText("Send a message");

            fireEvent.change(input, { target: { value: "Test message" } });
            fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

            expect(mockOnSend).not.toHaveBeenCalled();
        });

        it("should allow newline with Shift+Enter", () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");

            fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

            expect(mockOnSend).not.toHaveBeenCalled();
            // Optionally check if input value contains newline, though TextareaAutosize might handle actual rendering
        });
    });

    describe("File upload functionality", () => {
        it("keeps an active uploader mounted when the attachment panel is collapsed", () => {
            renderMessageInput({
                enableRag: true,
                initialShowFileUpload: true,
            });
            fireEvent.click(screen.getByTestId("start-upload-button"));
            fireEvent.change(screen.getByPlaceholderText("Send a message"), {
                target: { value: "Read the file" },
            });
            fireEvent.click(screen.getByTestId("hide-file-upload-button"));
            expect(screen.getByTestId("fileuploader-mock")).toBeInTheDocument();
            expect(screen.getByTestId("fileuploader-mock")).not.toBeVisible();
            expect(screen.getByTestId("chat-send-button")).toBeDisabled();
            fireEvent.click(screen.getByTestId("file-plus-button"));
            fireEvent.click(screen.getByTestId("complete-uploads-button"));
            expect(screen.getByTestId("chat-send-button")).not.toBeDisabled();
        });

        it.each([
            ["null", null],
            ["missing", undefined],
            ["empty", ""],
            ["matching legacy", "same-content-hash"],
        ])("sends every distinct uploaded file with %s hashes", (_, hash) => {
            const mediaUtils = require("../../utils/mediaUtils");
            mediaUtils.isSupportedFileUrl.mockReturnValue(true);
            const consoleLog = jest
                .spyOn(console, "log")
                .mockImplementation(() => {});

            try {
                mockCompletedUploads = [
                    {
                        url: "https://example.com/first.pdf",
                        displayFilename: "first.pdf",
                        mimeType: "application/pdf",
                        hash,
                    },
                    {
                        url: "https://example.com/second.docx",
                        displayFilename: "second.docx",
                        mimeType:
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        hash,
                        converted: {
                            url: "https://example.com/second.md",
                            blobPath: "chats/test/second.md",
                        },
                    },
                    {
                        url: "https://example.com/third.png",
                        displayFilename: "third.png",
                        mimeType: "image/png",
                        hash,
                    },
                ];
                renderMessageInput({
                    enableRag: true,
                    initialShowFileUpload: true,
                });

                fireEvent.click(screen.getByTestId("complete-uploads-button"));
                fireEvent.change(
                    screen.getByPlaceholderText("Send a message"),
                    {
                        target: { value: "Compare all three files" },
                    },
                );
                fireEvent.click(screen.getByTestId("send-button"));

                expect(mockOnSend).toHaveBeenCalledTimes(1);
                const parts = mockOnSend.mock.calls[0][0].map((part) =>
                    JSON.parse(part),
                );
                expect(parts.slice(1)).toEqual([
                    expect.objectContaining({
                        type: "file",
                        file: "https://example.com/first.pdf",
                        displayFilename: "first.pdf",
                    }),
                    expect.objectContaining({
                        type: "file",
                        file: "https://example.com/second.md",
                        blobPath: "chats/test/second.md",
                        displayFilename: "second.docx",
                    }),
                    expect.objectContaining({
                        type: "image_url",
                        image_url: { url: "https://example.com/third.png" },
                        displayFilename: "third.png",
                    }),
                ]);
            } finally {
                mockCompletedUploads = [];
                mediaUtils.isSupportedFileUrl.mockReset();
                consoleLog.mockRestore();
            }
        });

        it("attaches the same uploaded URL only once when completion is repeated", () => {
            const mediaUtils = require("../../utils/mediaUtils");
            mediaUtils.isSupportedFileUrl.mockReturnValue(true);
            const consoleLog = jest
                .spyOn(console, "log")
                .mockImplementation(() => {});

            try {
                mockCompletedUploads = [
                    {
                        url: "https://example.com/first.pdf",
                        mimeType: "application/pdf",
                        hash: null,
                    },
                ];
                renderMessageInput({
                    enableRag: true,
                    initialShowFileUpload: true,
                });
                fireEvent.click(screen.getByTestId("complete-uploads-button"));
                fireEvent.click(screen.getByTestId("complete-uploads-button"));
                fireEvent.change(
                    screen.getByPlaceholderText("Send a message"),
                    {
                        target: { value: "Read the file" },
                    },
                );
                fireEvent.click(screen.getByTestId("send-button"));

                expect(mockOnSend).toHaveBeenCalledTimes(1);
                const parts = mockOnSend.mock.calls[0][0].map((part) =>
                    JSON.parse(part),
                );
                expect(parts.slice(1)).toEqual([
                    expect.objectContaining({
                        type: "file",
                        file: "https://example.com/first.pdf",
                    }),
                ]);
            } finally {
                mockCompletedUploads = [];
                mediaUtils.isSupportedFileUrl.mockReset();
                consoleLog.mockRestore();
            }
        });

        it("should not show file upload button when enableRag is false", () => {
            renderMessageInput({ enableRag: false });
            expect(
                screen.queryByTestId("file-plus-button"),
            ).not.toBeInTheDocument();
        });

        it("should handle file upload through FileUploader", () => {
            renderMessageInput({
                enableRag: true,
                initialShowFileUpload: true,
            });
            expect(screen.getByTestId("fileuploader-mock")).toBeInTheDocument();

            // The test now just verifies FileUploader is rendered
            // To properly test the interaction, the mock FileUploader would need to call its props.
            // For example, if FileUploader calls setFiles internally:
            // const setFilesMock = jest.fn();
            // React.useState = jest.fn().mockReturnValueOnce([[], setFilesMock]);
            // fireEvent(...) on the mock fileuploader that calls props.setFiles
        });

        it("should attach selected Chat Files through the shared event", async () => {
            jest.spyOn(
                require("../../utils/mediaUtils"),
                "isSupportedFileUrl",
            ).mockImplementation(() => true);
            const consoleLog = jest
                .spyOn(console, "log")
                .mockImplementation(() => {});

            try {
                renderMessageInput({
                    chatId: "chat-1",
                    enableRag: true,
                });

                act(() => {
                    window.dispatchEvent(
                        new CustomEvent("concierge:chat-files-attach", {
                            detail: {
                                chatId: "chat-1",
                                files: [
                                    {
                                        url: "https://files.example.com/report.pdf",
                                        filename: "report.pdf",
                                        hash: "hash-1",
                                        mimeType: "application/pdf",
                                    },
                                ],
                            },
                        }),
                    );
                });

                expect(
                    await screen.findByTestId("fileuploader-mock"),
                ).toBeInTheDocument();
                expect(screen.getByText("report.pdf")).toBeInTheDocument();
            } finally {
                consoleLog.mockRestore();
            }
        });
    });

    describe("Input state management", () => {
        it("should update input value on change", () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            fireEvent.change(input, { target: { value: "New message" } });
            expect(input.value).toBe("New message");
        });

        it("should clear input after submission", async () => {
            renderMessageInput();
            const input = screen.getByPlaceholderText("Send a message");
            fireEvent.change(input, { target: { value: "Test message" } });

            fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

            await waitFor(() => {
                expect(mockOnSend).toHaveBeenCalledWith([
                    JSON.stringify({ type: "text", text: "Test message" }),
                ]);
            });
            expect(input.value).toBe("");
        });

        it("should maintain input value when loading", () => {
            renderMessageInput({ loading: true });
            const input = screen.getByPlaceholderText("Send a message");
            fireEvent.change(input, { target: { value: "Test message" } });
            expect(input.value).toBe("Test message");
        });
    });

    describe("Button states", () => {
        it("retains an unconfirmed follow-up across remounts and preserves newer typing", async () => {
            let confirm;
            const inject = jest.fn(
                () =>
                    new Promise((resolve) => {
                        confirm = resolve;
                    }),
            );
            const props = {
                chatId: "follow-up-test",
                isStreaming: true,
                onInjectMessage: inject,
            };
            const { unmount } = renderMessageInput(props);
            const input = () => screen.getByPlaceholderText("Send a message");
            const submit = () =>
                fireEvent.click(screen.getByTestId("chat-send-button"));
            fireEvent.change(input(), {
                target: { value: "finish the article" },
            });
            submit();
            submit();
            expect(inject).toHaveBeenCalledTimes(1);
            await act(async () => confirm(false));
            unmount();
            renderMessageInput(props);
            expect(input()).toHaveValue("finish the article");
            submit();
            expect(inject.mock.calls[1]).toEqual(inject.mock.calls[0]);
            fireEvent.change(input(), {
                target: { value: "a newer instruction" },
            });
            await act(async () => confirm(true));
            expect(input()).toHaveValue("a newer instruction");
        });

        it("keeps Stop visible and disabled while idle", () => {
            renderMessageInput();
            const stop = screen.getByRole("button", { name: "Stop" });
            expect(stop).toBeDisabled();
            fireEvent.click(stop);
            expect(mockOnStopStreaming).not.toHaveBeenCalled();
        });

        it("should show stop button when streaming", () => {
            renderMessageInput({ isStreaming: true });
            const stopButton = screen.getByRole("button", { name: /stop/i });
            expect(stopButton).toBeInTheDocument();
        });

        it.each(["ltr", "rtl"])(
            "keeps Stop independent of Send and follow-ups (%s)",
            (direction) => {
                document.documentElement.dir = direction;
                try {
                    const inject = jest.fn(),
                        stop = jest.fn();
                    renderMessageInput({
                        isStreaming: true,
                        onStopStreaming: stop,
                        onInjectMessage: inject,
                    });
                    const send = screen.getByTestId("chat-send-button");
                    fireEvent.click(send);
                    expect(stop).not.toHaveBeenCalled();
                    fireEvent.change(
                        screen.getByPlaceholderText("Send a message"),
                        { target: { value: "أكمل" } },
                    );
                    fireEvent.click(send);
                    expect(inject).toHaveBeenCalledWith(
                        "أكمل",
                        expect.any(String),
                    );
                    fireEvent.click(send);
                    expect(stop).not.toHaveBeenCalled();
                    fireEvent.click(
                        screen.getByRole("button", { name: "Stop" }),
                    );
                    expect(stop).toHaveBeenCalledTimes(1);
                } finally {
                    document.documentElement.removeAttribute("dir");
                }
            },
        );

        it("should show send button when not streaming", () => {
            renderMessageInput({ isStreaming: false });
            const sendButton = screen.getByTestId("send-button");
            expect(sendButton).toBeInTheDocument();
        });

        it("should disable send button when loading but show enabled stop button", () => {
            renderMessageInput({ loading: true });
            const stopButton = screen.getByRole("button", { name: /stop/i });
            expect(stopButton).toBeInTheDocument();
            expect(stopButton).not.toBeDisabled(); // Stop button should be enabled

            expect(screen.getByTestId("chat-send-button")).toBeDisabled();
        });

        it("should disable send button when input is empty", () => {
            renderMessageInput();
            const sendButton = screen.getByRole("button", { name: /send/i });
            expect(sendButton).toBeDisabled();
        });

        it("should call onStopStreaming when stop button is clicked during streaming", () => {
            renderMessageInput({
                isStreaming: true,
                onStopStreaming: mockOnStopStreaming,
            });
            const stopButton = screen.getByRole("button", { name: /stop/i });
            fireEvent.click(stopButton);
            expect(mockOnStopStreaming).toHaveBeenCalled();
        });

        it("should call onStopStreaming when stop button is clicked during loading", () => {
            const mockOnStopStreamingLocal = jest.fn();
            renderMessageInput({
                loading: true,
                onStopStreaming: mockOnStopStreamingLocal,
            });
            const stopButton = screen.getByRole("button", { name: /stop/i });
            fireEvent.click(stopButton);
            expect(mockOnStopStreamingLocal).toHaveBeenCalled();
        });
    });

    describe("URL handling", () => {
        it("should correctly process various YouTube URL formats", async () => {
            const youtubeUrls = [
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "https://youtu.be/dQw4w9WgXcQ",
            ];

            renderMessageInputWithLoadingHarness({
                enableRag: true,
                initialShowFileUpload: false,
            });

            // Send all YouTube URLs
            for (let i = 0; i < youtubeUrls.length; i++) {
                const youtubeUrl = youtubeUrls[i];
                const input = screen.getByPlaceholderText("Send a message");
                fireEvent.change(input, { target: { value: youtubeUrl } });
                const submitButton = screen.getByTestId("send-button");

                fireEvent.click(submitButton);

                // Wait for onSend to be called (confirms form was submitted)
                await waitFor(() => {
                    expect(mockOnSend).toHaveBeenCalledTimes(i + 1);
                });

                // Validate the last call matches the URL we just submitted
                expect(mockOnSend).toHaveBeenLastCalledWith([
                    JSON.stringify({ type: "text", text: youtubeUrl }),
                ]);

                // Verify input is cleared after submission
                await waitFor(() => {
                    expect(input.value).toBe("");
                });
            }

            // Verify all calls were made
            expect(mockOnSend).toHaveBeenCalledTimes(youtubeUrls.length);
        });

        it("should handle media URLs by adding to urlsData and enabling send", async () => {
            jest.spyOn(
                require("../../utils/mediaUtils"),
                "isSupportedFileUrl",
            ).mockImplementation(() => true);

            const setUrlsDataMock = jest.fn();
            const originalUseState = React.useState;

            // Mock useState to intercept setUrlsData
            let urlsDataState = [];
            let filesDataState = [];
            let inputValueState = "";
            let showFileUploadState = false;
            let lengthLimitAlertState = {
                show: false,
                actualLength: 0,
                source: "",
            };

            jest.spyOn(React, "useState").mockImplementation((initialValue) => {
                if (typeof initialValue === "string") {
                    // inputValue
                    const [value, setValue] = originalUseState(initialValue);
                    inputValueState = value;
                    return [
                        value,
                        (val) => {
                            inputValueState =
                                typeof val === "function"
                                    ? val(inputValueState)
                                    : val;
                            setValue(val);
                        },
                    ];
                }
                if (Array.isArray(initialValue) && initialValue.length === 0) {
                    // urlsData or files
                    if (
                        React.useState.mock.calls.filter(
                            (c) => Array.isArray(c[0]) && c[0].length === 0,
                        ).length === 1
                    ) {
                        // First array state is urlsData
                        const [value, setValue] =
                            originalUseState(initialValue);
                        urlsDataState = value;
                        return [
                            value,
                            (val) => {
                                urlsDataState =
                                    typeof val === "function"
                                        ? val(urlsDataState)
                                        : val;
                                setUrlsDataMock(val);
                                setValue(val);
                            },
                        ];
                    } else {
                        // Second array state is files
                        const [value, setValue] =
                            originalUseState(initialValue);
                        filesDataState = value;
                        return [
                            value,
                            (val) => {
                                filesDataState =
                                    typeof val === "function"
                                        ? val(filesDataState)
                                        : val;
                                setValue(val);
                            },
                        ];
                    }
                }
                if (typeof initialValue === "boolean") {
                    // showFileUpload
                    const [value, setValue] = originalUseState(initialValue);
                    showFileUploadState = value;
                    return [
                        value,
                        (val) => {
                            showFileUploadState =
                                typeof val === "function"
                                    ? val(showFileUploadState)
                                    : val;
                            setValue(val);
                        },
                    ];
                }
                if (
                    initialValue &&
                    typeof initialValue === "object" &&
                    Object.prototype.hasOwnProperty.call(initialValue, "show")
                ) {
                    // lengthLimitAlert
                    const [value, setValue] = originalUseState(initialValue);
                    lengthLimitAlertState = value;
                    return [
                        value,
                        (val) => {
                            lengthLimitAlertState =
                                typeof val === "function"
                                    ? val(lengthLimitAlertState)
                                    : val;
                            setValue(val);
                        },
                    ];
                }
                return originalUseState(initialValue);
            });

            renderMessageInput({
                enableRag: true,
                initialShowFileUpload: true,
            }); // show file upload to have addUrl available

            const input = screen.getByPlaceholderText("Send a message");
            const mediaUrl = "https://example.com/image.jpg";

            // For now, ensure it doesn't crash due to getData.
            const clipboardData = createMockClipboardData({ plain: mediaUrl });
            await userEvent.paste(input, mediaUrl, { clipboardData });

            // Wait for any state updates to complete
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            expect(input.value).toBe(mediaUrl); // Default paste behavior
            const sendButton = screen.getByTestId("send-button");
            // If urlsData was populated AND input has text, send should be enabled.
            // Since we only pasted text, and urlsData isn't populated by this paste action,
            // sendButton should be enabled if input is not empty.
            expect(sendButton).not.toBeDisabled();

            React.useState.mockRestore(); // Restore original useState
        });
    });

    describe("Read-only mode", () => {
        it("should disable input in read-only mode", () => {
            renderMessageInput({ viewingReadOnlyChat: true });
            const input = screen.getByPlaceholderText("Send a message");
            const submitButton = screen.getByRole("button", { name: /send/i });

            expect(input).toBeDisabled();
            expect(submitButton).toBeDisabled();
        });

        it("should not allow form submission in read-only mode", () => {
            renderMessageInput({ viewingReadOnlyChat: true });
            const input = screen.getByPlaceholderText("Send a message");

            // Try to change input (should not work if truly disabled, but fireEvent bypasses some checks)
            fireEvent.change(input, { target: { value: "Test message" } });
            fireEvent.keyDown(input, { key: "Enter", shiftKey: false });

            expect(mockOnSend).not.toHaveBeenCalled();
        });

        it("shows copy and continue banner in read-only mode", () => {
            const onCopyAndContinue = jest.fn();
            renderMessageInput({
                viewingReadOnlyChat: true,
                onCopyAndContinue,
            });

            expect(
                screen.getByTestId("copy-and-continue-button"),
            ).toBeInTheDocument();
            fireEvent.click(screen.getByTestId("copy-and-continue-button"));
            expect(onCopyAndContinue).toHaveBeenCalledTimes(1);
        });
    });

    describe("File upload with missing activeChatId", () => {
        beforeEach(() => {
            // Mock console.warn to verify warning messages
            jest.spyOn(console, "warn").mockImplementation(() => {});
        });

        afterEach(() => {
            // Restore console.warn
            console.warn.mockRestore();
            // Reset the mock to return test-chat-id for other tests
            mockUseGetActiveChatId.mockReturnValue("test-chat-id");
        });

        it("should disable file upload button when activeChatId is null", () => {
            mockUseGetActiveChatId.mockReturnValue(null);

            renderMessageInput({ enableRag: true });

            const fileButton = screen.getByTestId("file-plus-button");
            expect(fileButton).toBeDisabled();
            expect(fileButton).toHaveClass("cursor-not-allowed", "opacity-50");
            expect(fileButton).toHaveAttribute(
                "title",
                "File upload requires an active chat",
            );
        });

        it("should not open file upload when button is clicked without activeChatId", () => {
            mockUseGetActiveChatId.mockReturnValue(null);

            renderMessageInput({ enableRag: true });

            const fileButton = screen.getByTestId("file-plus-button");
            fireEvent.click(fileButton);

            expect(
                screen.queryByTestId("fileuploader-mock"),
            ).not.toBeInTheDocument();
        });

        it("should prevent file paste handling when activeChatId is missing", async () => {
            mockUseGetActiveChatId.mockReturnValue(null);

            renderMessageInput({ enableRag: true });

            const input = screen.getByPlaceholderText("Send a message");
            const mockFile = new File(["test-image-data"], "test.png", {
                type: "image/png",
            });

            const clipboardData = createMockClipboardData({
                items: [
                    {
                        kind: "file",
                        type: "image/png",
                        getAsFile: () => mockFile,
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData });

            // File upload should not be shown since activeChatId is missing
            expect(
                screen.queryByTestId("fileuploader-mock"),
            ).not.toBeInTheDocument();
        });

        it("should prevent HTML image paste handling when activeChatId is missing", async () => {
            mockUseGetActiveChatId.mockReturnValue(null);

            renderMessageInput({ enableRag: true });

            const input = screen.getByPlaceholderText("Send a message");
            const htmlContent = '<img src="data:image/png;base64,test">';

            // Set up fetch mock before the paste event
            const fetchMock = jest.fn().mockImplementation(() =>
                Promise.resolve({
                    ok: true,
                    blob: () =>
                        Promise.resolve(
                            new Blob(["test"], { type: "image/png" }),
                        ),
                }),
            );
            global.fetch = fetchMock;

            const clipboardData = createMockClipboardData({
                html: htmlContent,
                items: [
                    {
                        kind: "string",
                        type: "text/html",
                        getAsString: (callback) => callback(htmlContent),
                    },
                ],
            });

            await userEvent.paste(input, "", { clipboardData });
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });

            // File upload should not be shown since activeChatId is missing
            expect(
                screen.queryByTestId("fileuploader-mock"),
            ).not.toBeInTheDocument();
            // Fetch should not be called for data URI processing since file processing was skipped
            expect(fetchMock).not.toHaveBeenCalledWith(
                "data:image/png;base64,test",
            );
        });

        it("should enable file upload button when activeChatId is available", () => {
            mockUseGetActiveChatId.mockReturnValue("test-chat-id");

            renderMessageInput({ enableRag: true });

            const fileButton = screen.getByTestId("file-plus-button");
            expect(fileButton).not.toBeDisabled();
            expect(fileButton).not.toHaveClass(
                "cursor-not-allowed",
                "opacity-50",
            );
            expect(fileButton).toHaveAttribute("title", "Upload files");
        });

        it("should not fall back to another window's global activeChatId when an explicit empty chatId prop is passed", () => {
            mockUseGetActiveChatId.mockReturnValue("other-window-chat-id");
            window.localStorage.setItem(
                "chat_input_drafts_v1",
                JSON.stringify({
                    "other-window-chat-id": "Draft from another window",
                }),
            );

            renderMessageInput({ enableRag: true, chatId: "" });

            const input = screen.getByPlaceholderText("Send a message");
            expect(input).toHaveValue("");
            const fileButton = screen.getByTestId("file-plus-button");
            expect(fileButton).toBeDisabled();

            fireEvent.change(input, { target: { value: "Typing locally" } });
            expect(
                JSON.parse(window.localStorage.getItem("chat_input_drafts_v1")),
            ).toEqual({
                "other-window-chat-id": "Draft from another window",
            });
        });
    });
});
