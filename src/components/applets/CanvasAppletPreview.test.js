import React from "react";
import { render, screen } from "@testing-library/react";
import CanvasAppletPreview from "./CanvasAppletPreview";

jest.mock("@/src/contexts/ThemeProvider", () => ({
    ThemeContext: require("react").createContext({ theme: "dark" }),
}));
jest.mock("@/src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "rtl" }),
}));
jest.mock(
    "@/src/components/sandbox/OutputSandbox",
    () =>
        function Sandbox({ content, documentUrl }) {
            return (
                <pre data-testid="sandbox" data-path={documentUrl}>
                    {content}
                </pre>
            );
        },
);
const applet = {
    _id: "507f1f77bcf86cd799439011",
    name: "Demo",
    isOwner: true,
    workspacePath: "/workspace/files/applets/507f1f77bcf86cd799439011.html",
    html: "<p>draft</p>",
    htmlVersions: [{ content: "<p>first</p>" }],
    widgetHtml: "<p>compact</p>",
};
it.each([
    ["draft", "draft"],
    ["1", "first"],
    ["widget", "compact"],
    ["local", "unsaved"],
])(
    "runs the selected %s in the authenticated SDK sandbox",
    async (view, expected) => {
        fetch.mockResolvedValueOnce({ ok: true, json: async () => applet });
        sessionStorage.setItem(
            "applet-preview:507f1f77bcf86cd799439011",
            "<p>unsaved</p>",
        );
        render(
            <CanvasAppletPreview id="507f1f77bcf86cd799439011" view={view} />,
        );
        const sandbox = await screen.findByTestId("sandbox");
        expect(sandbox.textContent).toContain(expected);
        expect(sandbox.textContent).toContain(
            'name="applet-id" content="507f1f77bcf86cd799439011"',
        );
        expect(sandbox.dataset.path).toBe(applet.workspacePath);
    },
);
it.each([
    [false, "draft", {}],
    [true, "9", applet],
    [
        true,
        "local",
        { ...applet, isOwner: false, shareRole: "viewer", isShared: true },
    ],
])(
    "fails closed for unavailable or unauthorized previews",
    async (ok, view, record) => {
        fetch.mockResolvedValueOnce({ ok, json: async () => record });
        render(
            <CanvasAppletPreview id="507f1f77bcf86cd799439011" view={view} />,
        );
        await screen.findByText("canvas.previewUnavailable");
        expect(screen.queryByTestId("sandbox")).toBeNull();
    },
);

it("does not fetch a registry record for the SDK documentation placeholder", async () => {
    fetch.mockClear();
    render(<CanvasAppletPreview id="YOUR_APPLET_MONGO_ID" view="draft" />);
    await screen.findByText("canvas.previewUnavailable");
    expect(fetch).not.toHaveBeenCalled();
});
