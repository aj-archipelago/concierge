import React from "react";
import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import HtmlPreviewTabContent from "../HtmlPreviewTabContent";

jest.mock("react-i18next", () => ({
    __esModule: true,
    useTranslation: () => ({
        t: (key) => key,
    }),
    initReactI18next: {
        type: "3rdParty",
        init: () => {},
    },
}));

jest.mock("@/components/ui/dropdown-menu", () => ({
    DropdownMenu: ({ children }) => (
        <div data-testid="dropdown-menu">{children}</div>
    ),
    DropdownMenuTrigger: ({ children }) => children,
    DropdownMenuContent: ({ children }) => (
        <div data-testid="dropdown-menu-content">{children}</div>
    ),
    DropdownMenuItem: ({ children, disabled, onSelect, className }) => (
        <button
            type="button"
            disabled={Boolean(disabled)}
            className={className}
            onClick={(event) => onSelect?.(event)}
        >
            {children}
        </button>
    ),
    DropdownMenuSeparator: () => <hr />,
}));
jest.mock("@/components/ui/tabs", () => ({
    Tabs: ({ children, defaultValue }) => (
        <div data-testid="tabs" data-default-value={defaultValue}>
            {children}
        </div>
    ),
    TabsContent: ({ children, className, value }) => (
        <div data-testid={`tab-content-${value}`} className={className}>
            {children}
        </div>
    ),
    TabsList: ({ children }) => <div>{children}</div>,
    TabsTrigger: ({ children, value }) => (
        <button data-testid={`tab-trigger-${value}`}>{children}</button>
    ),
}));

jest.mock("@/components/ui/alert-dialog", () => ({
    AlertDialog: ({ children, open }) =>
        open ? <div data-testid="alert-dialog">{children}</div> : null,
    AlertDialogAction: ({ children, ...props }) => (
        <button {...props}>{children}</button>
    ),
    AlertDialogCancel: ({ children, ...props }) => (
        <button {...props}>{children}</button>
    ),
    AlertDialogContent: ({ children }) => (
        <div role="alertdialog">{children}</div>
    ),
    AlertDialogDescription: ({ children }) => <p>{children}</p>,
    AlertDialogFooter: ({ children }) => <div>{children}</div>,
    AlertDialogHeader: ({ children }) => <div>{children}</div>,
    AlertDialogTitle: ({ children }) => <h2>{children}</h2>,
}));

jest.mock("@monaco-editor/react", () => ({
    __esModule: true,
    default: ({ onChange, options, value }) => (
        <textarea
            data-testid="monaco-editor"
            data-readonly={String(Boolean(options?.readOnly))}
            onChange={(event) => onChange?.(event.target.value)}
            readOnly={Boolean(options?.readOnly)}
            value={value || ""}
        />
    ),
}));

jest.mock("@/src/contexts/ThemeProvider", () => {
    const { createContext } = require("react");
    return {
        ThemeContext: createContext({ theme: "light" }),
    };
});

jest.mock("@/src/contexts/LanguageProvider", () => {
    const { createContext } = require("react");
    return {
        LanguageContext: createContext({ direction: "ltr", language: "en" }),
    };
});

jest.mock("@/src/utils/appletHtmlUtils", () => ({
    injectAppletIdMeta: (html) => html,
}));

jest.mock("next/navigation", () => ({
    useSearchParams: jest.fn(() => new URLSearchParams("")),
}));

// OutputSandbox is the real /applet sandbox — its internals (Tailwind script,
// theme wrapping, iframe, observers) aren't relevant here. The mock just
// surfaces the props the canvas passes in so tests can verify they're correct.
jest.mock("@/src/components/sandbox/OutputSandbox", () => {
    const R = require("react");
    return {
        __esModule: true,
        default: R.forwardRef(function MockOutputSandbox(
            { content, theme, height, autoResize = true },
            ref,
        ) {
            return (
                <div
                    ref={ref}
                    data-testid="output-sandbox"
                    data-theme={theme}
                    data-height={height}
                    data-auto-resize={String(autoResize)}
                    data-content={content || ""}
                    title="Output Sandbox"
                />
            );
        }),
    };
});

const mockUseContentLoader = jest.fn(({ inlineContent, url }) => ({
    loading: false,
    error: null,
    content: inlineContent || (url ? "<html>loaded from url</html>" : null),
    contentKey: "key-1",
    retry: jest.fn(),
}));

jest.mock("../useContentLoader", () => ({
    useContentLoader: (args) => mockUseContentLoader(args),
}));

jest.mock("@/components/share/ShareButton", () => ({
    __esModule: true,
    default: function MockShareButton({ entityType, entityId }) {
        return (
            <button
                type="button"
                data-testid="share-button"
                data-entity-type={entityType}
                data-entity-id={entityId}
            >
                Share
            </button>
        );
    },
}));

jest.mock("../TabContentLoader", () => ({
    TabContentLoader: ({ error, loading }) => (
        <div
            data-testid="tab-content-loader"
            data-loading={String(Boolean(loading))}
        >
            {error}
        </div>
    ),
}));

// Mock the publish dialog: mirrors real behavior of surfacing onConfirm errors
jest.mock("../CanvasAppletPublishDialog", () => {
    const R = require("react");
    return {
        __esModule: true,
        default: function MockCanvasAppletPublishDialog({
            isOpen,
            onClose,
            onConfirm,
            isPending,
            isUpdate,
        }) {
            const [error, setError] = R.useState("");
            R.useEffect(() => {
                if (!isOpen) setError("");
            }, [isOpen]);
            if (!isOpen) return null;
            return (
                <div data-testid="publish-dialog">
                    <span data-testid="publish-dialog-is-update">
                        {String(isUpdate)}
                    </span>
                    {error ? (
                        <p data-testid="publish-dialog-error">{error}</p>
                    ) : null}
                    <button
                        type="button"
                        data-testid="publish-dialog-confirm"
                        onClick={async () => {
                            setError("");
                            try {
                                await onConfirm({
                                    appletName: "Test Applet",
                                    publishToAppStore: false,
                                    appName: "",
                                    appIcon: "AppWindow",
                                    appSlug: "",
                                    appDescription: "",
                                });
                            } catch (e) {
                                setError(
                                    e?.message ||
                                        String(e || "An error occurred"),
                                );
                            }
                        }}
                    >
                        Confirm
                    </button>
                    <button
                        type="button"
                        data-testid="publish-dialog-close"
                        onClick={onClose}
                    >
                        Close
                    </button>
                    {isPending ? <span data-testid="publish-pending" /> : null}
                </div>
            );
        },
    };
});

jest.mock("../CanvasAppletManageDialog", () => ({
    __esModule: true,
    default: ({ isOpen, onClose, onUnpublish, isPending }) =>
        isOpen ? (
            <div data-testid="manage-dialog">
                <button
                    data-testid="manage-dialog-unpublish"
                    onClick={onUnpublish}
                >
                    Unpublish
                </button>
                <button data-testid="manage-dialog-close" onClick={onClose}>
                    Close
                </button>
                {isPending && <span data-testid="manage-pending" />}
            </div>
        ) : null,
}));

jest.mock("@/src/components/apps/AppletMetadataDialog", () => ({
    __esModule: true,
    default: function MockAppletMetadataDialog({
        applet,
        isOpen,
        onClose,
        onSaved,
    }) {
        if (!isOpen) return null;
        return (
            <div data-testid="metadata-dialog" data-applet-id={applet?._id}>
                <button
                    type="button"
                    data-testid="metadata-dialog-save"
                    onClick={() =>
                        onSaved?.({
                            ...applet,
                            app: {
                                ...(applet?.app || {}),
                                name: "Renamed Applet",
                            },
                        })
                    }
                >
                    Save metadata
                </button>
                <button type="button" onClick={onClose}>
                    Close metadata
                </button>
            </div>
        );
    },
}));

const HTML_CONTENT =
    '<html><head></head><body><div class="flex">Test</div></body></html>';

const APPLET_ID = "507f1f77bcf86cd799439011";

const makeAppletRecord = (publishedVersionIndex = null) => ({
    _id: APPLET_ID,
    name: "Test Applet",
    version: 2,
    isOwner: true,
    publishedVersionIndex,
    htmlVersions:
        publishedVersionIndex != null ? [{ content: HTML_CONTENT }] : [],
    app: null,
});

const makeAppletRecordWithVersions = (htmlVersions) => ({
    ...makeAppletRecord(null),
    htmlVersions: htmlVersions.map((content) => ({ content })),
});

// Renders HtmlPreviewTabContent so tests can drive publish/manage/fullscreen
// by clicking the inline controls the user sees (next to the Preview/Code
// tabs), the same way Canvas does at runtime.
function renderComponent(props = {}) {
    return render(
        <HtmlPreviewTabContent
            tabId="tab-1"
            initialContent={{
                htmlContent: HTML_CONTENT,
                title: "Preview",
                ...props.initialContent,
            }}
            isActive={true}
            {...props}
        />,
    );
}

const findFullScreenButton = () =>
    screen.findByRole("button", { name: /full screen/i });
const findSaveButton = () => screen.findByRole("button", { name: /^save$/i });
const findPublishButton = () =>
    screen.findByRole("button", { name: /^publish$/i });
const findManageButton = () =>
    screen.findByRole("button", { name: /(published|update)/i });
const findEditVersionButton = () =>
    screen.findByRole("button", { name: /edit this version/i });
const findEditMetadataButton = () =>
    screen.findByRole("button", { name: /edit metadata/i });

function StatefulCanvasPreview({ initialContent, records }) {
    const [content, setContent] = React.useState({
        htmlContent: HTML_CONTENT,
        title: "Preview",
        appletId: APPLET_ID,
        ...initialContent,
    });
    const recordQueueRef = React.useRef(records || []);

    global.fetch.mockImplementation(async (url, options) => {
        if (options?.method === "PUT") {
            return {
                ok: true,
                json: async () => ({}),
            };
        }
        if (String(url).includes(`/api/canvas-applets/${APPLET_ID}`)) {
            const nextRecord =
                recordQueueRef.current.length > 1
                    ? recordQueueRef.current.shift()
                    : recordQueueRef.current[0];
            return {
                ok: true,
                json: async () => nextRecord,
            };
        }
        return {
            ok: false,
            json: async () => ({}),
        };
    });

    return (
        <HtmlPreviewTabContent
            tabId="tab-1"
            initialContent={content}
            isActive={true}
            onContentChange={(_tabId, patch) =>
                setContent((current) => ({ ...current, ...patch }))
            }
        />
    );
}

describe("HtmlPreviewTabContent", () => {
    beforeEach(() => {
        global.fetch = jest.fn();
        mockUseContentLoader.mockImplementation(({ inlineContent, url }) => ({
            loading: false,
            error: null,
            content:
                inlineContent || (url ? "<html>loaded from url</html>" : null),
            contentKey: "key-1",
            retry: jest.fn(),
        }));
    });

    afterEach(() => {
        cleanup();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it("previews standalone HTML without looking up an example applet ID", () => {
        const htmlContent =
            '<html><head><meta name="applet-id" content="YOUR_APPLET_MONGO_ID"></head><body>Draft</body></html>';
        renderComponent({
            initialContent: { htmlContent, appletId: "YOUR_APPLET_MONGO_ID" },
        });
        expect(
            global.fetch.mock.calls.some(([url]) =>
                String(url).includes("/api/canvas-applets/"),
            ),
        ).toBe(false);
        expect(screen.getAllByTestId("output-sandbox").length).toBeGreaterThan(
            0,
        );
    });

    it("renders the preview through OutputSandbox with the active theme", () => {
        global.fetch.mockResolvedValue({ ok: false });

        renderComponent();

        const sandbox = screen.getByTestId("output-sandbox");
        expect(sandbox).toBeInTheDocument();
        expect(sandbox).toHaveAttribute("data-content", HTML_CONTENT);
        // ThemeContext default in this suite is "light"
        expect(sandbox).toHaveAttribute("data-theme", "light");
        expect(sandbox).toHaveAttribute("data-height", "100%");
        expect(sandbox).toHaveAttribute("data-auto-resize", "false");
        expect(screen.getByTestId("tab-content-preview")).toHaveClass(
            "overflow-auto",
        );
    });

    it("uses registered inline applet HTML without immediately refetching the draft URL", () => {
        global.fetch.mockResolvedValue({ ok: false });

        renderComponent({
            initialContent: {
                appletId: APPLET_ID,
                url: "https://files.example/applet.html",
                htmlContent: HTML_CONTENT,
            },
        });

        expect(mockUseContentLoader).toHaveBeenLastCalledWith(
            expect.objectContaining({
                inlineContent: HTML_CONTENT,
                reloadKey: undefined,
            }),
        );
    });

    it("defers streaming preview updates and patches the stable iframe after idle", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });

        const { rerender } = render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: HTML_CONTENT,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        const visibleFrame = screen.getByTitle("Preview");
        expect(visibleFrame.contentDocument.body.innerHTML).toContain("Test");
        expect(visibleFrame).toHaveAttribute("scrolling", "auto");

        const updatedHtml =
            "<html><body><main>Updated preview</main></body></html>";

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: updatedHtml,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
        expect(visibleFrame.contentDocument.body.innerHTML).toContain("Test");
        expect(visibleFrame.contentDocument.body.innerHTML).not.toContain(
            "Updated preview",
        );

        await act(async () => {
            jest.advanceTimersByTime(1000);
        });

        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
        expect(visibleFrame.contentDocument.body.innerHTML).toContain("Test");
        expect(visibleFrame.contentDocument.body.innerHTML).not.toContain(
            "Updated preview",
        );

        await act(async () => {
            jest.advanceTimersByTime(1500);
        });

        await waitFor(() => {
            expect(visibleFrame.contentDocument.body.innerHTML).toContain(
                "Updated preview",
            );
        });
        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
    });

    it("applies document styling edits to an already loaded streaming preview", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });
        const props = { tabId: "tab-1", isActive: true };
        const { rerender } = render(
            <HtmlPreviewTabContent
                {...props}
                initialContent={{
                    htmlContent:
                        '<html class="paper"><head></head><body class="first">Report</body></html>',
                    htmlStatus: "generating",
                    title: "Preview",
                }}
            />,
        );
        const iframe = screen.getByTitle("Preview");
        expect(iframe.contentDocument.body.className).toBe("first");
        rerender(
            <HtmlPreviewTabContent
                {...props}
                initialContent={{
                    htmlContent:
                        '<html class="ink"><head></head><body class="second">Report</body></html>',
                    htmlStatus: "generating",
                    title: "Preview",
                }}
            />,
        );
        await act(async () => {
            jest.advanceTimersByTime(2500);
        });
        await waitFor(() =>
            expect(iframe.contentDocument.body.className).toBe("second"),
        );
        expect(iframe.contentDocument.documentElement.className).toBe("ink");
    });

    it("patches streamed applet bodies with scripts without rewriting the iframe", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });

        const { rerender } = render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: HTML_CONTENT,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        const visibleFrame = screen.getByTitle("Preview");
        const openSpy = jest.spyOn(visibleFrame.contentDocument, "open");
        const updatedHtml =
            "<html><head></head><body><main>Updated preview</main><script>window.ready = true;</script></body></html>";

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: updatedHtml,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        await act(async () => {
            jest.advanceTimersByTime(2500);
        });

        await waitFor(() => {
            expect(visibleFrame.contentDocument.body.innerHTML).toContain(
                "Updated preview",
            );
        });
        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
        expect(openSpy).not.toHaveBeenCalled();
    });

    it("wraps the first streamed HTML in the sandbox when generation starts empty", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });

        const { rerender } = render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: "",
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        const visibleFrame = screen.getByTitle("Preview");
        expect(visibleFrame.contentDocument.body.innerHTML).toBe("");

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: HTML_CONTENT,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        await act(async () => {
            jest.advanceTimersByTime(2500);
        });

        await waitFor(() => {
            expect(visibleFrame.contentDocument.body.innerHTML).toContain(
                "Test",
            );
        });
        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
        expect(visibleFrame.contentDocument.head.innerHTML).toContain(
            "/applet-sdk.js",
        );
    });

    it("waits for body content before rendering head-only streaming chunks", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });

        const { rerender } = render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: "",
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        const visibleFrame = screen.getByTitle("Preview");
        const openSpy = jest.spyOn(visibleFrame.contentDocument, "open");

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent:
                        "<!DOCTYPE html><html><head><style>body{color:red}",
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        await act(async () => {
            jest.advanceTimersByTime(5000);
        });

        expect(openSpy).not.toHaveBeenCalled();
        expect(visibleFrame.contentDocument.body.innerHTML).toBe("");

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent:
                        "<!DOCTYPE html><html><head><style>body{color:red}</style></head><body><main>Ready preview</main></body></html>",
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        await act(async () => {
            jest.advanceTimersByTime(2500);
        });

        await waitFor(() => {
            expect(visibleFrame.contentDocument.body.innerHTML).toContain(
                "Ready preview",
            );
        });
    });

    it("clears the stable streaming iframe when generated HTML resets to empty", async () => {
        jest.useFakeTimers();
        global.fetch.mockResolvedValue({ ok: false });

        const { rerender } = render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: HTML_CONTENT,
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        const visibleFrame = screen.getByTitle("Preview");
        expect(visibleFrame.contentDocument.body.innerHTML).toContain("Test");

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: "",
                    htmlStatus: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        await act(async () => {
            jest.advanceTimersByTime(2500);
        });

        await waitFor(() => {
            expect(visibleFrame.contentDocument.body.innerHTML).toBe("");
        });
        expect(screen.getByTitle("Preview")).toBe(visibleFrame);
    });

    it("renders the shared AppletCreationStudio inside the blocking overlay while streaming initial HTML", () => {
        global.fetch.mockResolvedValue({ ok: false });

        render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: HTML_CONTENT,
                    htmlStatus: "generating",
                    htmlPrompt: "A luminous starfield explorer",
                    htmlStage: "generating",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        expect(screen.getByTitle("Preview")).toBeInTheDocument();
        const overlay = screen.getByTestId("generating-applet-overlay");
        expect(overlay).toHaveClass(
            "pointer-events-auto",
            "backdrop-blur-[1px]",
        );
        expect(
            screen.getByTestId("applet-creation-studio"),
        ).toBeInTheDocument();
        expect(
            screen.getByText("A luminous starfield explorer"),
        ).toBeInTheDocument();
        expect(screen.getByText("Live build stream")).toBeInTheDocument();
    });

    it("shows an error state when applet generation fails", () => {
        render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: "",
                    htmlStatus: "error",
                    htmlError: "Cortex returned 500",
                    title: "Preview",
                }}
                isActive={true}
            />,
        );

        expect(screen.getByRole("status")).toHaveTextContent(
            "canvas.previewUnavailable",
        );
        expect(
            screen.queryByText("Cortex returned 500"),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText("Generating applet..."),
        ).not.toBeInTheDocument();
    });

    it("keeps the generating overlay instead of showing an empty URL error while HTML is pending", () => {
        mockUseContentLoader.mockReturnValue({
            loading: false,
            error: "No URL provided",
            content: null,
            contentKey: "empty",
            retry: jest.fn(),
        });

        render(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: "",
                    htmlStatus: "generating",
                    title: "Generating applet...",
                }}
                isActive={true}
            />,
        );

        expect(
            screen.queryByTestId("tab-content-loader"),
        ).not.toBeInTheDocument();
        expect(
            screen.getByTestId("applet-creation-studio"),
        ).toBeInTheDocument();
        expect(screen.getByText("Designing your app...")).toBeInTheDocument();
    });

    it("opens and closes a full screen preview overlay", async () => {
        global.fetch.mockResolvedValue({ ok: false });

        renderComponent();

        await userEvent.click(await findFullScreenButton());

        const dialog = screen.getByRole("dialog", {
            name: "Full screen applet preview",
        });
        expect(dialog).toBeInTheDocument();
        // Two OutputSandbox instances render (inline + fullscreen wrapper);
        // the fullscreen one is what matters here.
        const sandboxes = screen.getAllByTestId("output-sandbox");
        expect(sandboxes.length).toBeGreaterThanOrEqual(2);
        expect(sandboxes[sandboxes.length - 1]).toHaveAttribute(
            "data-auto-resize",
            "false",
        );

        await userEvent.click(
            screen.getByLabelText("Close full screen preview"),
        );

        await waitFor(() => {
            expect(
                screen.queryByRole("dialog", {
                    name: "Full screen applet preview",
                }),
            ).not.toBeInTheDocument();
        });
    });

    it("hides applet header controls until applet metadata has loaded", async () => {
        let resolveAppletRecord;
        const appletRecordPromise = new Promise((resolve) => {
            resolveAppletRecord = resolve;
        });
        global.fetch.mockReturnValue(appletRecordPromise);

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        expect(
            screen.queryByRole("button", { name: /full screen/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /^save$/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /^publish$/i }),
        ).not.toBeInTheDocument();

        await act(async () => {
            resolveAppletRecord({
                ok: true,
                json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
            });
            await appletRecordPromise;
        });

        expect(await findFullScreenButton()).toBeInTheDocument();
        expect(await findPublishButton()).toBeInTheDocument();
    });

    it("does not refetch applet metadata when the window receives focus", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
        });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        await waitFor(() => {
            expect(global.fetch).toHaveBeenCalledTimes(1);
        });

        fireEvent.focus(window);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("reports Draft as editable when no saved version is explicitly selected", async () => {
        const onContentChange = jest.fn();
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
        });

        renderComponent({
            onContentChange,
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        await waitFor(() =>
            expect(onContentChange).toHaveBeenCalledWith(
                "tab-1",
                expect.objectContaining({
                    appletActiveVersionIndex: null,
                    appletActiveVersionNumber: null,
                    appletIsViewingDraft: true,
                }),
            ),
        );
    });

    it("does not loop when a saved-version transition is reflected back through canvas state", async () => {
        const draftHtml = "<html>draft-v2</html>";
        const consoleErrorSpy = jest
            .spyOn(console, "error")
            .mockImplementation(() => {});

        render(
            <StatefulCanvasPreview
                initialContent={{
                    htmlContent: draftHtml,
                    title: "Preview",
                    appletId: APPLET_ID,
                }}
                records={[
                    makeAppletRecordWithVersions(["<html>saved-v1</html>"]),
                    makeAppletRecordWithVersions([
                        "<html>saved-v1</html>",
                        draftHtml,
                    ]),
                ]}
            />,
        );

        await userEvent.click(await findSaveButton());

        await waitFor(() =>
            expect(
                global.fetch.mock.calls.some(
                    (call) => call[1]?.method === "PUT",
                ),
            ).toBe(true),
        );
        expect(await screen.findByText("v2/2")).toBeInTheDocument();
        expect(
            consoleErrorSpy.mock.calls.some((call) =>
                String(call[0]).includes("Maximum update depth"),
            ),
        ).toBe(false);
    });

    it("keeps an agent-saved pending version selected while metadata refetch is stale", async () => {
        const draftHtml = "<html>draft-v4</html>";
        const onContentChange = jest.fn();

        global.fetch.mockResolvedValue({
            ok: true,
            json: async () =>
                makeAppletRecordWithVersions([
                    "<html>saved-v1</html>",
                    "<html>saved-v2</html>",
                    "<html>saved-v3</html>",
                ]),
        });

        const { rerender } = renderComponent({
            onContentChange,
            initialContent: {
                htmlContent: draftHtml,
                title: "Preview",
                appletId: APPLET_ID,
                appletVersionCount: 3,
                appletIsViewingDraft: true,
            },
        });

        expect(await screen.findByText("Draft")).toBeInTheDocument();

        rerender(
            <HtmlPreviewTabContent
                tabId="tab-1"
                initialContent={{
                    htmlContent: draftHtml,
                    title: "Preview",
                    appletId: APPLET_ID,
                    appletVersionKey: 2,
                    appletVersionCount: 4,
                    appletActiveVersionIndex: 3,
                    appletActiveVersionNumber: 4,
                    appletIsViewingDraft: false,
                }}
                isActive={true}
                onContentChange={onContentChange}
            />,
        );

        expect(await screen.findByText("v4/4")).toBeInTheDocument();
        expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
            "data-content",
            draftHtml,
        );
        expect(onContentChange).toHaveBeenCalledWith(
            "tab-1",
            expect.objectContaining({
                appletActiveVersionIndex: 3,
                appletActiveVersionNumber: 4,
                appletIsViewingDraft: false,
            }),
        );
        expect(onContentChange).not.toHaveBeenCalledWith(
            "tab-1",
            expect.objectContaining({
                appletActiveVersionIndex: 2,
                appletActiveVersionNumber: 3,
            }),
        );
    });

    it("does not report Draft during an incoming agent-saved version sync", async () => {
        const draftHtml = "<html>draft-v4</html>";
        const onContentChange = jest.fn();

        global.fetch.mockResolvedValue({
            ok: true,
            json: async () =>
                makeAppletRecordWithVersions([
                    "<html>saved-v1</html>",
                    "<html>saved-v2</html>",
                    "<html>saved-v3</html>",
                ]),
        });

        renderComponent({
            onContentChange,
            initialContent: {
                htmlContent: draftHtml,
                title: "Preview",
                appletId: APPLET_ID,
                appletVersionKey: 2,
                appletVersionCount: 4,
                appletActiveVersionIndex: 3,
                appletActiveVersionNumber: 4,
                appletIsViewingDraft: false,
            },
        });

        expect(await screen.findByText("v4/4")).toBeInTheDocument();
        expect(onContentChange).toHaveBeenCalledWith(
            "tab-1",
            expect.objectContaining({
                appletActiveVersionIndex: 3,
                appletActiveVersionNumber: 4,
                appletIsViewingDraft: false,
            }),
        );
        expect(onContentChange).not.toHaveBeenCalledWith(
            "tab-1",
            expect.objectContaining({
                appletActiveVersionIndex: null,
                appletActiveVersionNumber: null,
                appletIsViewingDraft: true,
            }),
        );
    });

    it("shows Share button for applet owners after metadata loads", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                isOwner: true,
            }),
        });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        const shareButton = await screen.findByTestId("share-button");
        expect(shareButton).toHaveAttribute("data-entity-type", "applet");
        expect(shareButton).toHaveAttribute("data-entity-id", APPLET_ID);
    });

    it("hides Share button for shared non-owner applets", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                isOwner: false,
                shareRole: "editor",
            }),
        });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        await findPublishButton();
        expect(screen.queryByTestId("share-button")).not.toBeInTheDocument();
    });

    it("opens the applet metadata dialog from the canvas toolbar", async () => {
        const onContentChange = jest.fn();
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                isOwner: true,
            }),
        });

        renderComponent({
            onContentChange,
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Preview",
                appletId: APPLET_ID,
            },
        });

        await userEvent.click(await findEditMetadataButton());

        expect(screen.getByTestId("metadata-dialog")).toHaveAttribute(
            "data-applet-id",
            APPLET_ID,
        );

        await userEvent.click(screen.getByTestId("metadata-dialog-save"));

        expect(onContentChange).toHaveBeenCalledWith("tab-1", {
            title: "Renamed Applet",
        });
    });

    it("closes the full screen preview when Escape is pressed", async () => {
        global.fetch.mockResolvedValue({ ok: false });

        renderComponent();

        await userEvent.click(await findFullScreenButton());
        expect(
            screen.getByRole("dialog", {
                name: "Full screen applet preview",
            }),
        ).toBeInTheDocument();

        await userEvent.keyboard("{Escape}");

        await waitFor(() => {
            expect(
                screen.queryByRole("dialog", {
                    name: "Full screen applet preview",
                }),
            ).not.toBeInTheDocument();
        });
    });

    it("renders generic HTML in hidden-chrome mode with overlay controls", async () => {
        const onCloseCanvas = jest.fn();
        global.fetch.mockResolvedValue({ ok: false });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Report",
                canvasChrome: "hidden",
            },
            onCloseCanvas,
        });

        expect(
            screen.queryByTestId("tab-trigger-preview"),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByTestId("tab-trigger-code"),
        ).not.toBeInTheDocument();
        expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
            "data-content",
            HTML_CONTENT,
        );

        await userEvent.click(
            screen.getByRole("button", { name: "Full Screen" }),
        );
        expect(
            screen.getByRole("dialog", {
                name: "Full screen applet preview",
            }),
        ).toBeInTheDocument();

        await userEvent.click(
            screen.getByRole("button", { name: "Close canvas" }),
        );
        expect(onCloseCanvas).toHaveBeenCalledTimes(1);
    });

    it("uses a dedicated applet-editor layout without canvas extras", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                widgetHtml: "<html>widget</html>",
            }),
        });

        renderComponent({
            editorLayout: "applet-editor",
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Toronto Weather",
                appletId: APPLET_ID,
                appletViewMode: "widget",
            },
        });

        expect(screen.getByTestId("tab-trigger-preview")).toBeInTheDocument();
        expect(screen.getByTestId("applet-view-widget")).toHaveClass(
            "whitespace-nowrap",
            "shrink-0",
        );
        expect(screen.queryByTestId("share-button")).not.toBeInTheDocument();

        await waitFor(() => {
            expect(
                screen.getByTestId("applet-editor-widget-actions"),
            ).toBeInTheDocument();
        });
        expect(
            screen.getByRole("button", { name: "Regenerate widget" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Save widget" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /^publish$/i }),
        ).not.toBeInTheDocument();
    });

    it("does not show Generating applet when the widget already exists", async () => {
        global.fetch.mockImplementation(async (url, options = {}) => {
            const href = String(url);
            if (
                options.method === "POST" &&
                href.includes("/api/generate-applet")
            ) {
                throw new Error("should not generate a widget that exists");
            }
            if (href.includes("/runtime")) {
                throw new Error(
                    "should not fetch runtime when the record has widgetHtml",
                );
            }
            return {
                ok: true,
                json: async () => ({
                    ...makeAppletRecordWithVersions([HTML_CONTENT]),
                    widgetHtml: "<html>saved-widget</html>",
                }),
            };
        });

        renderComponent({
            editorLayout: "applet-editor",
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "News desk",
                appletId: APPLET_ID,
                appletViewMode: "widget",
            },
        });

        await waitFor(() => {
            expect(
                screen
                    .getAllByTestId("output-sandbox")
                    .some(
                        (node) =>
                            node.getAttribute("data-content") ===
                            "<html>saved-widget</html>",
                    ),
            ).toBe(true);
        });
        expect(
            screen.queryByTestId("generating-applet-overlay"),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText("Generating applet..."),
        ).not.toBeInTheDocument();
    });

    it("does not leave Generating applet stuck while the applet record is still loading", async () => {
        let releaseRecord;
        const recordReady = new Promise((resolve) => {
            releaseRecord = resolve;
        });

        global.fetch.mockImplementation(async (url) => {
            const href = String(url);
            if (href.includes("/runtime")) {
                return new Promise(() => {});
            }
            if (href.includes(`/api/canvas-applets/${APPLET_ID}`)) {
                await recordReady;
                return {
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecordWithVersions([HTML_CONTENT]),
                        widgetHtml: "<html>saved-widget</html>",
                    }),
                };
            }
            return { ok: false };
        });

        renderComponent({
            editorLayout: "applet-editor",
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "News desk",
                appletId: APPLET_ID,
                appletViewMode: "widget",
            },
        });

        expect(
            screen.queryByTestId("generating-applet-overlay"),
        ).not.toBeInTheDocument();

        await act(async () => {
            releaseRecord();
        });

        await waitFor(() => {
            expect(
                screen
                    .getAllByTestId("output-sandbox")
                    .some(
                        (node) =>
                            node.getAttribute("data-content") ===
                            "<html>saved-widget</html>",
                    ),
            ).toBe(true);
        });
        expect(
            screen.queryByTestId("generating-applet-overlay"),
        ).not.toBeInTheDocument();
    });

    it("previews a regenerated widget without saving until Save widget", async () => {
        const savedWidget = "<html>saved-widget</html>";
        const generatedWidget = "<html>generated-widget</html>";
        const putBodies = [];

        global.fetch.mockImplementation(async (url, options = {}) => {
            const href = String(url);
            if (options.method === "PUT") {
                putBodies.push(JSON.parse(options.body || "{}"));
                return { ok: true, json: async () => ({}) };
            }
            if (href.includes("/runtime") && !href.includes("variant=")) {
                return {
                    ok: true,
                    json: async () => ({
                        applet: { runtimeHtml: HTML_CONTENT },
                    }),
                };
            }
            if (options.method === "POST" && href.endsWith("/widget")) {
                return {
                    ok: true,
                    json: async () => ({
                        status: "ready",
                        html: generatedWidget,
                    }),
                };
            }
            return {
                ok: true,
                json: async () => ({
                    ...makeAppletRecordWithVersions([HTML_CONTENT]),
                    widgetHtml: savedWidget,
                }),
            };
        });

        renderComponent({
            editorLayout: "applet-editor",
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Toronto Weather",
                appletId: APPLET_ID,
                appletViewMode: "widget",
            },
        });

        await waitFor(() => {
            expect(
                screen.getByTestId("applet-regenerate-widget"),
            ).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(
                screen
                    .getAllByTestId("output-sandbox")
                    .some(
                        (node) =>
                            node.getAttribute("data-content") === savedWidget,
                    ),
            ).toBe(true);
        });

        await userEvent.click(screen.getByTestId("applet-regenerate-widget"));

        await waitFor(() => {
            expect(
                screen
                    .getAllByTestId("output-sandbox")
                    .some(
                        (node) =>
                            node.getAttribute("data-content") ===
                            generatedWidget,
                    ),
            ).toBe(true);
        });
        expect(putBodies).toEqual([]);

        await userEvent.click(
            screen.getByRole("button", { name: "Save widget" }),
        );

        await waitFor(() => {
            expect(putBodies).toEqual([{ widgetHtml: generatedWidget }]);
        });
    });

    it("keeps the main canvas chrome when canvasChrome is leftover in tab state", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                widgetHtml: "<html>widget</html>",
            }),
        });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Toronto Weather",
                appletId: APPLET_ID,
                appletViewMode: "widget",
                canvasChrome: "applet-editor",
            },
        });

        await waitFor(() => {
            expect(screen.getByTestId("share-button")).toBeInTheDocument();
        });
        expect(
            screen.queryByTestId("applet-editor-widget-actions"),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Regenerate widget" }),
        ).toBeInTheDocument();
    });

    it("stacks the chat canvas toolbar so widget controls are not on one cramped row", async () => {
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                ...makeAppletRecordWithVersions([HTML_CONTENT]),
                widgetHtml: "<html>widget</html>",
            }),
        });

        renderComponent({
            initialContent: {
                htmlContent: HTML_CONTENT,
                title: "Headline Generator",
                appletId: APPLET_ID,
                appletViewMode: "widget",
            },
        });

        const toolbar = screen.getByTestId("applet-canvas-toolbar");
        expect(toolbar).toHaveClass("@container", "flex-col", "items-start");
        expect(toolbar).not.toHaveClass("sm:flex-nowrap");
        expect(screen.getByTestId("applet-view-full")).toHaveClass(
            "whitespace-nowrap",
            "shrink-0",
        );
        const regenerate = await screen.findByRole("button", {
            name: "Regenerate widget",
        });
        expect(regenerate).toBeInTheDocument();
        expect(
            screen.getByTestId("applet-canvas-more-actions"),
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Save widget" })).toHaveClass(
            "w-10",
        );
    });

    describe("Publish actions", () => {
        it("refreshes the version browser when an applet sync saves a new version", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => makeAppletRecordWithVersions(["v1"]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions(["v1", HTML_CONTENT]),
                });

            const { rerender } = renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await waitFor(() => {
                expect(global.fetch).toHaveBeenCalledTimes(1);
            });
            expect(screen.queryByText("v2/2")).not.toBeInTheDocument();

            rerender(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{
                        htmlContent: HTML_CONTENT,
                        title: "Preview",
                        appletId: APPLET_ID,
                        appletVersionKey: 1,
                        appletVersionCount: 2,
                    }}
                    isActive={true}
                />,
            );

            expect(screen.getByText("v2/2")).toBeInTheDocument();
        });

        it("labels uncheckpointed live content instead of calling it the latest saved version", async () => {
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () =>
                    makeAppletRecordWithVersions([
                        "<html>saved-v1</html>",
                        "<html>saved-v2</html>",
                    ]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>live blob</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("Draft")).toBeInTheDocument();
            expect(screen.queryByText("v2/2")).not.toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>live blob</html>",
            );
        });

        it("can navigate from a saved version back to Draft", async () => {
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () =>
                    makeAppletRecordWithVersions([
                        "<html>saved-v1</html>",
                        "<html>saved-v2</html>",
                    ]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>live draft</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("Draft")).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v2/2")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v2</html>",
            );

            await userEvent.click(screen.getByTitle("Next version"));
            expect(screen.getByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>live draft</html>",
            );
        });

        it("switches from a saved version to Draft when the applet is restored for editing", async () => {
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () =>
                    makeAppletRecordWithVersions([
                        "<html>saved-v1</html>",
                        "<html>saved-v2</html>",
                    ]),
            });

            const { rerender } = renderComponent({
                initialContent: {
                    htmlContent: "<html>original draft</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("Draft")).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v2/2")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v2</html>",
            );

            rerender(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{
                        htmlContent: "<html>restored draft</html>",
                        title: "Preview",
                        appletId: APPLET_ID,
                        appletIsViewingDraft: true,
                    }}
                    isActive={true}
                />,
            );

            expect(screen.getByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>restored draft</html>",
            );
        });

        it("keeps an older copied version as Draft when canvas state follows Draft", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            "<html>saved-v3</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            "<html>saved-v3</html>",
                        ]),
                });

            const { rerender } = renderComponent({
                initialContent: {
                    htmlContent: "<html>saved-v3</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("v3/3")).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v1/3")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v1</html>",
            );

            await userEvent.click(await findEditVersionButton());
            expect(await screen.findByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v1</html>",
            );
            const restoreCall = global.fetch.mock.calls.find((call) => {
                if (call[1]?.method !== "PUT" || !call[0].includes(APPLET_ID)) {
                    return false;
                }
                return JSON.parse(call[1].body).restoreVersion === 1;
            });
            expect(restoreCall).toBeTruthy();

            rerender(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{
                        htmlContent: "<html>saved-v3</html>",
                        title: "Preview",
                        appletId: APPLET_ID,
                        appletIsViewingDraft: true,
                    }}
                    isActive={true}
                />,
            );

            expect(screen.getByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v1</html>",
            );
            expect(screen.queryByText("v3/3")).not.toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v3/3")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v3</html>",
            );

            await userEvent.click(screen.getByTitle("Next version"));
            expect(screen.getByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v1</html>",
            );
        });

        it("saves uncheckpointed Draft before offering publish", async () => {
            const draftHtml = "<html>live draft</html>";
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            draftHtml,
                        ]),
                });

            renderComponent({
                initialContent: {
                    htmlContent: draftHtml,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findSaveButton());

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(putCall).toBeTruthy();
            expect(JSON.parse(putCall[1].body)).toEqual({
                html: draftHtml,
                saveVersion: true,
            });

            expect(await screen.findByText("v3/3")).toBeInTheDocument();
            expect(await findPublishButton()).toBeInTheDocument();
            expect(
                screen.queryByRole("button", { name: /^save$/i }),
            ).not.toBeInTheDocument();
        });

        it("keeps showing Draft if the post-save version refetch is stale", async () => {
            const draftHtml = "<html>live draft</html>";
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                        ]),
                });

            renderComponent({
                initialContent: {
                    htmlContent: draftHtml,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findSaveButton());

            expect(await screen.findByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                draftHtml,
            );
            expect(screen.queryByText("v2/2")).not.toBeInTheDocument();
        });

        it("renders Publish button (not Published) for an unpublished applet", async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                    appletIsViewingDraft: false,
                },
            });

            expect(await findPublishButton()).toBeInTheDocument();
            expect(
                screen.queryByRole("button", { name: /^published$/i }),
            ).not.toBeInTheDocument();
        });

        it("opens publish dialog when the Publish button is clicked", async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findPublishButton());

            expect(screen.getByTestId("publish-dialog")).toBeInTheDocument();
        });
    });

    describe("Published / Manage actions", () => {
        it("renders Published button for a published applet", async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecord(0),
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(
                await screen.findByRole("button", { name: /published/i }),
            ).toBeInTheDocument();
        });

        it("opens manage dialog when the Published button is clicked", async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecord(0),
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findManageButton());

            expect(screen.getByTestId("manage-dialog")).toBeInTheDocument();
        });

        it("does not mark a duplicate saved version as Published just because its HTML matches", async () => {
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    ...makeAppletRecord(null),
                    publishedVersionIndex: 3,
                    htmlVersions: [
                        { content: "<html>saved-v1</html>" },
                        { content: "<html>duplicate-published</html>" },
                        { content: "<html>saved-v3</html>" },
                        { content: "<html>duplicate-published</html>" },
                    ],
                }),
            });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>duplicate-published</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("v4/4")).toBeInTheDocument();
            expect(
                screen.getByRole("button", { name: /^published$/i }),
            ).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            await userEvent.click(screen.getByTitle("Previous version"));

            expect(screen.getByText("v2/4")).toBeInTheDocument();
            expect(
                screen.queryByRole("button", { name: /^published$/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.getByRole("button", { name: /^republish$/i }),
            ).toBeInTheDocument();
        });

        it("refreshes publish state when an applet tool updates the active canvas tab", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            HTML_CONTENT,
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecord(null),
                        publishedVersionIndex: 1,
                        htmlVersions: [
                            { content: "<html>saved-v1</html>" },
                            { content: HTML_CONTENT },
                        ],
                    }),
                });

            const { rerender } = renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await findPublishButton()).toBeInTheDocument();

            rerender(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{
                        htmlContent: HTML_CONTENT,
                        title: "Preview",
                        appletId: APPLET_ID,
                        appletVersionKey: 2,
                    }}
                    isActive={true}
                />,
            );

            expect(
                await screen.findByRole("button", { name: /^published$/i }),
            ).toBeInTheDocument();
            expect(global.fetch).toHaveBeenCalledTimes(2);
        });
    });

    describe("handlePublish", () => {
        it("publishes the selected saved version without creating a duplicate version", async () => {
            // First fetch: get the applet record (unpublished)
            // Second fetch: PUT publish request
            // Third fetch: refetch after publishing
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([HTML_CONTENT]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => makeAppletRecord(0),
                });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findPublishButton());

            expect(screen.getByTestId("publish-dialog")).toBeInTheDocument();

            const confirmButton = screen.getByTestId("publish-dialog-confirm");
            await userEvent.click(confirmButton);

            await waitFor(() => {
                expect(
                    screen.queryByTestId("publish-dialog"),
                ).not.toBeInTheDocument();
            });

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(putCall).toBeTruthy();
            expect(JSON.parse(putCall[1].body)).toMatchObject({
                publishVersion: 1,
            });
            expect(JSON.parse(putCall[1].body)).not.toHaveProperty("publish");
            expect(JSON.parse(putCall[1].body)).not.toHaveProperty("html");
            // Omitting false preserves an existing App Store listing on the server.
            expect(JSON.parse(putCall[1].body)).not.toHaveProperty(
                "publishToAppStore",
            );
        });

        it("keeps saved versions read-only until the user copies one into Draft", async () => {
            const editedHtml =
                "<html><head></head><body><main>Edited</main></body></html>";

            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            HTML_CONTENT,
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            HTML_CONTENT,
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            HTML_CONTENT,
                            editedHtml,
                        ]),
                });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                    appletIsViewingDraft: false,
                },
            });

            expect(await findPublishButton()).toBeInTheDocument();
            await waitFor(() =>
                expect(screen.getByTestId("monaco-editor")).toHaveAttribute(
                    "data-readonly",
                    "true",
                ),
            );

            await userEvent.click(await findEditVersionButton());
            expect(await screen.findByText("Draft")).toBeInTheDocument();
            expect(screen.getByTestId("monaco-editor")).toHaveAttribute(
                "data-readonly",
                "false",
            );

            fireEvent.change(screen.getByTestId("monaco-editor"), {
                target: { value: editedHtml },
            });

            await userEvent.click(await findSaveButton());

            const putCall = global.fetch.mock.calls.find((call) => {
                if (call[1]?.method !== "PUT" || !call[0].includes(APPLET_ID)) {
                    return false;
                }
                return JSON.parse(call[1].body).saveVersion === true;
            });
            expect(putCall).toBeTruthy();
            expect(JSON.parse(putCall[1].body)).toEqual({
                html: editedHtml,
                saveVersion: true,
            });
            await waitFor(() => {
                expect(screen.getByText("v3/3")).toBeInTheDocument();
            });
            expect(screen.getByTestId("monaco-editor")).toHaveAttribute(
                "data-readonly",
                "true",
            );
        });

        it("keeps Edit visible but disabled while viewing Draft", async () => {
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () =>
                    makeAppletRecordWithVersions(["<html>saved-v1</html>"]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>draft</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("Draft")).toBeInTheDocument();
            expect(await findEditVersionButton()).toBeDisabled();
        });

        it("confirms before deleting a saved version and persists the next valid version", async () => {
            const onContentChange = jest.fn();
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions(["<html>saved-v1</html>"]),
                });

            renderComponent({
                onContentChange,
                initialContent: {
                    htmlContent: "<html>saved-v2</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                    appletIsViewingDraft: false,
                },
            });

            expect(await screen.findByText("v2/2")).toBeInTheDocument();
            expect(
                await screen.findByRole("button", {
                    name: "Delete version",
                }),
            ).toBeInTheDocument();
            await userEvent.click(
                screen.getByRole("button", { name: "Delete version" }),
            );
            expect(screen.getByRole("alertdialog")).toBeInTheDocument();
            expect(
                global.fetch.mock.calls.some(
                    (call) => call[1]?.method === "PUT",
                ),
            ).toBe(false);

            await userEvent.click(
                screen.getByRole("button", { name: "Delete" }),
            );

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(JSON.parse(putCall[1].body)).toEqual({ deleteVersion: 2 });
            await waitFor(() =>
                expect(onContentChange).toHaveBeenCalledWith(
                    "tab-1",
                    expect.objectContaining({
                        appletActiveVersionIndex: 0,
                        appletActiveVersionNumber: 1,
                        appletIsViewingDraft: false,
                    }),
                ),
            );
        });

        it("clamps a restored saved-version pointer after that version was deleted", async () => {
            const onContentChange = jest.fn();
            global.fetch.mockResolvedValueOnce({
                ok: true,
                json: async () =>
                    makeAppletRecordWithVersions(["<html>saved-v1</html>"]),
            });

            renderComponent({
                onContentChange,
                initialContent: {
                    htmlContent: "<html>deleted-saved-v2</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                    appletActiveVersionIndex: 1,
                    appletActiveVersionNumber: 2,
                    appletIsViewingDraft: false,
                },
            });

            expect(await screen.findByText("v1/1")).toBeInTheDocument();
            await waitFor(() =>
                expect(onContentChange).toHaveBeenCalledWith(
                    "tab-1",
                    expect.objectContaining({
                        appletActiveVersionIndex: 0,
                        appletActiveVersionNumber: 1,
                        appletIsViewingDraft: false,
                    }),
                ),
            );
            expect(onContentChange).not.toHaveBeenCalledWith(
                "tab-1",
                expect.objectContaining({
                    appletActiveVersionIndex: 1,
                    appletActiveVersionNumber: 2,
                }),
            );
        });

        it("confirms before clearing Draft and refreshes the tab HTML", async () => {
            const onContentChange = jest.fn();
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions(["<html>saved-v1</html>"]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                        ]),
                        workspacePath: "/workspace/files/applets/test.html",
                    }),
                });

            renderComponent({
                onContentChange,
                initialContent: {
                    htmlContent: "<html>draft</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                    workspacePath: "/workspace/files/applets/test.html",
                },
            });

            expect(await screen.findByText("Draft")).toBeInTheDocument();
            await userEvent.click(
                screen.getByRole("button", { name: "Clear Draft" }),
            );
            const dialog = screen.getByRole("alertdialog");
            expect(dialog).toBeInTheDocument();
            await userEvent.click(
                within(dialog).getByRole("button", { name: "Clear Draft" }),
            );

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(JSON.parse(putCall[1].body)).toEqual({ clearDraft: true });
            await waitFor(() =>
                expect(onContentChange).toHaveBeenCalledWith(
                    "tab-1",
                    expect.objectContaining({
                        htmlContent: "<html>saved-v1</html>",
                        workspacePath: "/workspace/files/applets/test.html",
                        appletActiveVersionIndex: 0,
                        appletActiveVersionNumber: 1,
                        appletIsViewingDraft: false,
                    }),
                ),
            );
        });

        it("can leave an edited Draft even when it was copied from the pinned latest version", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            "<html>saved-v3</html>",
                            "<html>saved-v4</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            "<html>saved-v3</html>",
                            "<html>saved-v4</html>",
                        ]),
                });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>saved-v4</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("v4/4")).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v3/4")).toBeInTheDocument();

            await userEvent.click(screen.getByTitle("Next version"));
            expect(screen.getByText("v4/4")).toBeInTheDocument();

            await userEvent.click(await findEditVersionButton());
            expect(await screen.findByText("Draft")).toBeInTheDocument();

            fireEvent.change(screen.getByTestId("monaco-editor"), {
                target: { value: "<html>edited draft</html>" },
            });

            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v4/4")).toBeInTheDocument();
            expect(screen.getByTestId("output-sandbox")).toHaveAttribute(
                "data-content",
                "<html>saved-v4</html>",
            );
            expect(screen.getByTestId("monaco-editor")).toHaveAttribute(
                "data-readonly",
                "true",
            );
        });

        it("publishes an older saved version by index instead of snapshotting it again", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([
                            "<html>saved-v1</html>",
                            "<html>saved-v2</html>",
                            "<html>saved-v3</html>",
                        ]),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecord(null),
                        publishedVersionIndex: 1,
                        htmlVersions: [
                            { content: "<html>saved-v1</html>" },
                            { content: "<html>saved-v2</html>" },
                            { content: "<html>saved-v3</html>" },
                        ],
                    }),
                });

            renderComponent({
                initialContent: {
                    htmlContent: "<html>saved-v3</html>",
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            expect(await screen.findByText("v3/3")).toBeInTheDocument();
            await userEvent.click(screen.getByTitle("Previous version"));
            expect(screen.getByText("v2/3")).toBeInTheDocument();
            await userEvent.click(await findPublishButton());
            await userEvent.click(screen.getByTestId("publish-dialog-confirm"));

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(putCall).toBeTruthy();
            expect(JSON.parse(putCall[1].body)).toMatchObject({
                publishVersion: 2,
            });
            expect(JSON.parse(putCall[1].body)).not.toHaveProperty("publish");
            expect(JSON.parse(putCall[1].body)).not.toHaveProperty("html");
        });

        it("surfaces API error message in the publish dialog when publish fails", async () => {
            global.fetch.mockImplementation((_url, opts) => {
                if (opts?.method === "PUT") {
                    return Promise.resolve({
                        ok: false,
                        json: async () => ({ error: "Slug already taken" }),
                    });
                }
                return Promise.resolve({
                    ok: true,
                    json: async () =>
                        makeAppletRecordWithVersions([HTML_CONTENT]),
                });
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findPublishButton());

            expect(screen.getByTestId("publish-dialog")).toBeInTheDocument();

            const confirmButton = screen.getByTestId("publish-dialog-confirm");
            await userEvent.click(confirmButton);

            await waitFor(() => {
                expect(
                    screen.getByTestId("publish-dialog-error"),
                ).toHaveTextContent("Slug already taken");
            });
            expect(screen.getByTestId("publish-dialog")).toBeInTheDocument();
            expect(
                screen.queryByTestId("publish-pending"),
            ).not.toBeInTheDocument();
        });

        it("closes publish dialog when Close is clicked", async () => {
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecordWithVersions([HTML_CONTENT]),
            });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findPublishButton());
            expect(screen.getByTestId("publish-dialog")).toBeInTheDocument();

            await userEvent.click(screen.getByTestId("publish-dialog-close"));

            expect(
                screen.queryByTestId("publish-dialog"),
            ).not.toBeInTheDocument();
        });
    });

    describe("Update published applet (unpublished changes)", () => {
        const OLD_PUBLISHED =
            "<html><head></head><body><p>Old</p></body></html>";

        it("saves Draft changes before offering to republish a published applet", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecord(0),
                        htmlVersions: [{ content: OLD_PUBLISHED }],
                    }),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({
                        ...makeAppletRecord(0),
                        htmlVersions: [
                            { content: OLD_PUBLISHED },
                            { content: HTML_CONTENT },
                        ],
                    }),
                });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findSaveButton());

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(putCall).toBeTruthy();
            expect(JSON.parse(putCall[1].body)).toEqual({
                html: HTML_CONTENT,
                saveVersion: true,
            });

            const republishButton = await screen.findByRole("button", {
                name: /republish/i,
            });
            await userEvent.click(republishButton);
            expect(
                await screen.findByTestId("publish-dialog"),
            ).toBeInTheDocument();
        });
    });

    describe("Saved HTML recovery", () => {
        it.each([
            { workspacePath: "/workspace/files/games/game.html" },
            { blobPath: "games/game.html" },
        ])(
            "restores a saved ordinary file through its durable identity: %j",
            (identity) => {
                render(
                    <HtmlPreviewTabContent
                        tabId="restored"
                        initialContent={{
                            type: "html",
                            ...identity,
                            url: "https://expired.example/game.html",
                        }}
                        isActive
                    />,
                );
                expect(mockUseContentLoader).toHaveBeenLastCalledWith(
                    expect.objectContaining({
                        url: "/api/workspace/file?path=%2Fworkspace%2Ffiles%2Fgames%2Fgame.html",
                        fetchOptions: { cache: "no-store" },
                    }),
                );
            },
        );

        it("offers file selection instead of a useless Retry when the identity is missing", () => {
            const browse = jest.fn();
            mockUseContentLoader.mockReturnValue({
                loading: false,
                error: "No URL provided",
                content: null,
                contentKey: 0,
                retry: jest.fn(),
            });
            render(
                <HtmlPreviewTabContent
                    tabId="lost"
                    initialContent={{ type: "html", title: "Saved game" }}
                    isActive
                    onBrowseFiles={browse}
                />,
            );
            expect(
                screen.queryByText("No URL provided"),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole("button", { name: "Retry" }),
            ).not.toBeInTheDocument();
            fireEvent.click(
                screen.getByRole("button", { name: "canvas.chooseFile" }),
            );
            expect(browse).toHaveBeenCalledTimes(1);
        });

        it("retries a recoverable load without displaying raw transport errors", () => {
            const retry = jest.fn();
            mockUseContentLoader.mockReturnValue({
                loading: false,
                error: "Failed to fetch private transport URL",
                content: null,
                contentKey: 0,
                retry,
            });
            render(
                <HtmlPreviewTabContent
                    tabId="retry"
                    initialContent={{
                        workspacePath: "/workspace/files/game.html",
                    }}
                    isActive
                />,
            );
            expect(
                screen.queryByText("Failed to fetch private transport URL"),
            ).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole("button", { name: "Retry" }));
            expect(retry).toHaveBeenCalledTimes(1);
        });
    });

    describe("Applet revalidation", () => {
        it("fetches the applet URL via API and patches canvas state on success", async () => {
            const onContentChange = jest.fn();
            const FILE_PATH = "https://cdn.example.com/applet.html";
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({ filePath: FILE_PATH }),
                })
                .mockResolvedValue({
                    ok: true,
                    json: async () => makeAppletRecord(null),
                });

            render(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{ appletId: APPLET_ID }}
                    isActive={true}
                    onContentChange={onContentChange}
                />,
            );

            await waitFor(() =>
                expect(onContentChange).toHaveBeenCalledWith("tab-1", {
                    url: FILE_PATH,
                }),
            );
            expect(onContentChange).not.toHaveBeenCalledWith(
                "tab-1",
                expect.objectContaining({ htmlStatus: "error" }),
            );
        });

        it("sets an error state when the revalidation API responds with a non-OK status", async () => {
            const onContentChange = jest.fn();
            global.fetch
                .mockResolvedValueOnce({ ok: false, json: async () => ({}) })
                .mockResolvedValue({
                    ok: true,
                    json: async () => makeAppletRecord(null),
                });

            render(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{ appletId: APPLET_ID }}
                    isActive={true}
                    onContentChange={onContentChange}
                />,
            );

            await waitFor(() =>
                expect(onContentChange).toHaveBeenCalledWith(
                    "tab-1",
                    expect.objectContaining({ htmlStatus: "error" }),
                ),
            );
            expect(onContentChange).not.toHaveBeenCalledWith(
                "tab-1",
                expect.objectContaining({ url: expect.anything() }),
            );
        });

        it("does not run revalidation when url is already present in canvas state", async () => {
            const onContentChange = jest.fn();
            global.fetch.mockResolvedValue({
                ok: true,
                json: async () => makeAppletRecord(null),
            });

            render(
                <HtmlPreviewTabContent
                    tabId="tab-1"
                    initialContent={{
                        appletId: APPLET_ID,
                        url: "https://cdn.example.com/existing.html",
                    }}
                    isActive={true}
                    onContentChange={onContentChange}
                />,
            );

            // Only the metadata fetch fires; revalidation is skipped (url present)
            await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
            expect(onContentChange).not.toHaveBeenCalledWith(
                "tab-1",
                expect.objectContaining({ url: expect.anything() }),
            );
        });
    });

    describe("handleUnpublish", () => {
        it("calls PUT API with unpublish flag and closes manage dialog on success", async () => {
            global.fetch
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => makeAppletRecord(0),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => ({}),
                })
                .mockResolvedValueOnce({
                    ok: true,
                    json: async () => makeAppletRecord(null),
                });

            renderComponent({
                initialContent: {
                    htmlContent: HTML_CONTENT,
                    title: "Preview",
                    appletId: APPLET_ID,
                },
            });

            await userEvent.click(await findManageButton());

            expect(screen.getByTestId("manage-dialog")).toBeInTheDocument();

            const unpublishButton = screen.getByTestId(
                "manage-dialog-unpublish",
            );
            await userEvent.click(unpublishButton);

            await waitFor(() => {
                expect(
                    screen.queryByTestId("manage-dialog"),
                ).not.toBeInTheDocument();
            });

            const putCall = global.fetch.mock.calls.find(
                (call) =>
                    call[1]?.method === "PUT" && call[0].includes(APPLET_ID),
            );
            expect(putCall).toBeTruthy();
            const body = JSON.parse(putCall[1].body);
            expect(body.unpublish).toBe(true);
        });
    });
});
