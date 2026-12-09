import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import OutputSandbox from "./OutputSandbox";
import { legacy } from "../../utils/__tests__/fixtures/legacyWidgetBackground.js";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key) => key,
    }),
}));

jest.mock("@/src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({
        language: "en",
        direction: "ltr",
    }),
}));

jest.mock("next/navigation", () => ({
    useRouter: jest.fn(() => ({
        push: jest.fn(),
        replace: jest.fn(),
    })),
    useSearchParams: jest.fn(() => new URLSearchParams("")),
}));

// Mock the convertMessageToMarkdown function
jest.mock("../chat/ChatMessage", () => {
    const React = require("react");
    return {
        convertMessageToMarkdown: jest.fn((message) => {
            return React.createElement(
                "div",
                {
                    "data-testid": "markdown-component",
                    "data-payload": message.payload,
                    "data-citations": message.tool,
                },
                "Mocked Markdown Component",
            );
        }),
    };
});

// Helper: wait for the async content setup to finish.
// The component uses document.write (or srcdoc fallback), both of which
// eventually call setIsLoading(false) making the loading status disappear.
const waitForContentReady = async () => {
    await waitFor(() => {
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
};

const dispatchIframeMessage = (iframe, data) => {
    const event = new MessageEvent("message", { data });
    const origin =
        window.location.origin || new URL(window.location.href).origin;
    Object.defineProperty(event, "source", {
        value: iframe.contentWindow,
    });
    Object.defineProperty(event, "origin", {
        value: origin,
    });
    window.dispatchEvent(event);
};

describe("OutputSandbox", () => {
    beforeEach(() => {
        // Clear all mocks before each test
        jest.clearAllMocks();
        const { useRouter, useSearchParams } = require("next/navigation");
        useRouter.mockReturnValue({
            push: jest.fn(),
            replace: jest.fn(),
        });
        useSearchParams.mockReturnValue(new URLSearchParams(""));
    });

    it("applies root and body styling edits after the frame is initialized", async () => {
        const { rerender } = render(
            <OutputSandbox content='<html class="first"><head></head><body class="paper"><p>Report</p></body></html>' />,
        );
        await waitForContentReady();
        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe.contentDocument.body.className).toBe("paper");
        rerender(
            <OutputSandbox content='<html class="revised" style="--accent:teal"><head></head><body class="ink"><p>Report</p></body></html>' />,
        );
        await waitFor(() =>
            expect(iframe.contentDocument.body.className).toBe("ink"),
        );
        expect(iframe.contentDocument.documentElement.className).toBe(
            "revised",
        );
        expect(
            iframe.contentDocument.documentElement.style.getPropertyValue(
                "--accent",
            ),
        ).toBe("teal");
    });

    it("repairs legacy background generation in direct editor previews", async () => {
        render(
            <OutputSandbox
                content={`<html><head></head><body><script>window.ConciergeSDK = {media: {ensureImage: async () => ({url: "https://example.test/image.png"})}};${legacy}</script></body></html>`}
            />,
        );
        await waitForContentReady();
        const iframe = screen.getByTitle("Output Sandbox");
        const rendered =
            iframe.contentDocument.documentElement.innerHTML || iframe.srcdoc;
        expect(rendered).toContain("media.ensureImage");
        expect(rendered).not.toContain("media.createImage(");
    });

    it("should render iframe with content", async () => {
        const content = "<div>Test content</div>";
        render(<OutputSandbox content={content} />);

        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe).toBeInTheDocument();

        await waitForContentReady();
    });

    it("does not write stale preview content twice in React strict mode", async () => {
        render(
            <React.StrictMode>
                <OutputSandbox content="<script>const STRINGS = {};</script>" />
            </React.StrictMode>,
        );
        const iframe = screen.getByTitle("Output Sandbox");
        const writeSpy = jest.spyOn(iframe.contentDocument, "write");

        await waitForContentReady();
        expect(writeSpy).toHaveBeenCalledTimes(1);
    });

    it("should render loading state initially", async () => {
        const content = "<div>Test content</div>";
        render(<OutputSandbox content={content} />);

        const loadingStatus = screen.getByRole("status", {
            name: "Loading...",
        });
        expect(loadingStatus).toBeInTheDocument();
        expect(
            screen.getByTestId("output-sandbox-loading-spinner"),
        ).toHaveClass("animate-spin");

        await waitForContentReady();
    });

    it("should replace llm-output bridge data with native output", async () => {
        const jsonContent = {
            markdown: "# Test Heading\n\nThis is a test paragraph.",
            citations: [
                { id: 1, text: "Citation 1" },
                { id: 2, text: "Citation 2" },
            ],
        };

        const content = `
            <div>
                <h1>Test Page</h1>
                <pre class="llm-output">${JSON.stringify(jsonContent)}</pre>
                <p>Other content</p>
            </div>
        `;

        render(<OutputSandbox content={content} />);

        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe).toBeInTheDocument();

        await waitForContentReady();
        const frame = within(iframe.contentDocument.body);
        await waitFor(() => {
            expect(frame.getByTestId("markdown-component")).toHaveTextContent(
                "Mocked Markdown Component",
            );
        });
    });

    it("should have proper iframe attributes", async () => {
        const content = "<div>Test content</div>";
        render(<OutputSandbox content={content} />);

        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe).toHaveAttribute(
            "sandbox",
            "allow-scripts allow-popups allow-forms allow-same-origin allow-downloads allow-presentation allow-modals",
        );
        expect(iframe).toHaveAttribute("title", "Output Sandbox");

        await waitForContentReady();
    });

    it("should accept custom height prop", async () => {
        const content = "<div>Test content</div>";
        const customHeight = "500px";
        render(<OutputSandbox content={content} height={customHeight} />);

        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe).toHaveStyle(`height: ${customHeight}`);

        await waitForContentReady();
    });

    it("can keep the iframe at a fixed height so its document scrolls internally", async () => {
        const content = "<div style='height:2000px'>Tall content</div>";
        render(
            <OutputSandbox
                content={content}
                height="100%"
                autoResize={false}
            />,
        );

        const iframe = screen.getByTitle("Output Sandbox");
        expect(iframe).toHaveStyle("height: 100%");
        expect(iframe).toHaveAttribute("scrolling", "auto");

        await waitForContentReady();
    });

    it("injects locale globals from LanguageContext", async () => {
        const React = require("react");
        const { LanguageContext } = require("@/src/contexts/LanguageProvider");
        const content = "<div>Test content</div>";

        render(
            <LanguageContext.Provider
                value={{ language: "ar", direction: "rtl" }}
            >
                <OutputSandbox content={content} />
            </LanguageContext.Provider>,
        );

        await waitForContentReady();

        const iframe = screen.getByTitle("Output Sandbox");
        const frameDoc =
            iframe.contentDocument || iframe.contentWindow?.document;
        expect(frameDoc?.documentElement.getAttribute("lang")).toBe("ar");
        expect(frameDoc?.documentElement.getAttribute("dir")).toBe("rtl");
        expect(frameDoc?.defaultView?.CONCIERGE_LANGUAGE).toBe("ar");
        expect(frameDoc?.defaultView?.CONCIERGE_DIRECTION).toBe("rtl");
    });

    it("injects APPLET_PARAMS from the page query string", async () => {
        const { useSearchParams } = require("next/navigation");
        useSearchParams.mockReturnValue(new URLSearchParams("foo=bar"));

        const content = "<div>Test content</div>";
        render(<OutputSandbox content={content} />);

        await waitForContentReady();

        const iframe = screen.getByTitle("Output Sandbox");
        const frameDoc =
            iframe.contentDocument || iframe.contentWindow?.document;
        expect(frameDoc?.defaultView?.APPLET_PARAMS).toEqual({ foo: "bar" });
    });

    it("handles applet navigation requests by pushing the host route", async () => {
        const { useRouter } = require("next/navigation");
        const router = {
            push: jest.fn(),
            replace: jest.fn(),
        };
        useRouter.mockReturnValue(router);

        render(<OutputSandbox content="<div>Test content</div>" />);
        await waitForContentReady();

        const iframe = screen.getByTitle("Output Sandbox");
        const postMessageSpy = jest.spyOn(iframe.contentWindow, "postMessage");

        dispatchIframeMessage(iframe, {
            type: "__CONCIERGE_NAVIGATION_REQUEST__",
            requestId: "nav-1",
            path: "/apps/foo?tab=details#top",
        });

        await waitFor(() => {
            expect(router.push).toHaveBeenCalledWith(
                "/apps/foo?tab=details#top",
            );
        });
        expect(router.replace).not.toHaveBeenCalled();
        expect(postMessageSpy).toHaveBeenCalledWith(
            {
                type: "__CONCIERGE_NAVIGATION_RESPONSE__",
                requestId: "nav-1",
                success: true,
                path: "/apps/foo?tab=details#top",
                replace: false,
            },
            window.location.origin || new URL(window.location.href).origin,
        );
    });

    it("rejects applet navigation requests for non-internal paths", async () => {
        const { useRouter } = require("next/navigation");
        const router = {
            push: jest.fn(),
            replace: jest.fn(),
        };
        useRouter.mockReturnValue(router);

        render(<OutputSandbox content="<div>Test content</div>" />);
        await waitForContentReady();

        const iframe = screen.getByTitle("Output Sandbox");
        const postMessageSpy = jest.spyOn(iframe.contentWindow, "postMessage");

        dispatchIframeMessage(iframe, {
            type: "__CONCIERGE_NAVIGATION_REQUEST__",
            requestId: "nav-2",
            path: "https://example.com/phish",
        });

        await waitFor(() => {
            expect(postMessageSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: "__CONCIERGE_NAVIGATION_RESPONSE__",
                    requestId: "nav-2",
                    success: false,
                }),
                window.location.origin || new URL(window.location.href).origin,
            );
        });
        expect(router.push).not.toHaveBeenCalled();
        expect(router.replace).not.toHaveBeenCalled();
    });
});
