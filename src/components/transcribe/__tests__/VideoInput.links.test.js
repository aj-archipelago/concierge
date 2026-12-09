/** @jest-environment jsdom */
import React, { useState } from "react";
import "@testing-library/jest-dom";
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
import VideoInput from "../VideoInput";

jest.mock("../../../App", () => ({
    ServerContext: require("react").createContext({
        serverUrl: "https://concierge.test",
    }),
    AuthContext: require("react").createContext({
        user: { contextId: "test-owner" },
    }),
}));
jest.mock("../../../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "rtl" }),
}));
jest.mock("../../../../config", () => ({
    __esModule: true,
    default: { endpoints: { mediaHelper: (url) => url } },
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../VideoSelector", () => ({
    __esModule: true,
    default: () => <div>Internal video search</div>,
}));

const target =
    "https://storage.googleapis.com/bucket/video.mp4?X-Goog-Credential=a%2Fb&X-Goog-Signature=secret";
let accept;
let duration;
let metadataError;
beforeEach(() => {
    accept = jest.fn();
    duration = 30;
    metadataError = true;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ url: target, contentType: "video/mp4" }),
    });
    const create = document.createElement.bind(document);
    jest.spyOn(document, "createElement").mockImplementation((tag, ...args) => {
        const element = create(tag, ...args);
        if (tag === "video") {
            element.load = jest.fn();
            Object.defineProperty(element, "duration", { get: () => duration });
            Object.defineProperty(element, "src", {
                set: () =>
                    queueMicrotask(() => {
                        if (metadataError)
                            element.onerror?.(new Event("error"));
                        else element.onloadedmetadata?.();
                    }),
            });
        }
        return element;
    });
});
afterEach(() => {
    jest.restoreAllMocks();
    delete global.fetch;
});
function Form({ initial = "https://short.example/example" }) {
    const [url, setUrl] = useState(initial);
    return (
        <VideoInput url={url} setUrl={setUrl} setVideoInformation={accept} />
    );
}
test("uses the resolved signed URL despite browser CORS failure and prevents duplicate submission", async () => {
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(
        screen.getByRole("button", { name: "Checking media link..." }),
    ).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() =>
        expect(accept).toHaveBeenCalledWith({
            videoUrl: target,
            transcriptionUrl: null,
        }),
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/transcribe/source");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
        url: "https://short.example/example",
    });
    expect(screen.getByRole("textbox")).toHaveValue(target);
});
test("editing the URL cancels validation and ignores a stale response", async () => {
    let finish;
    fetch.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            }),
    );
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const signal = fetch.mock.calls[0][1].signal;
    fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "https://short.example/new" },
    });
    expect(signal.aborted).toBe(true);
    await act(async () =>
        finish({ ok: true, json: async () => ({ url: target }) }),
    );
    expect(accept).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue(
        "https://short.example/new",
    );
});
test("closing the form cancels validation", () => {
    fetch.mockImplementationOnce(() => new Promise(() => {}));
    const view = render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    view.unmount();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
});
test("an expired link shows an actionable error without opening video search", async () => {
    fetch.mockResolvedValueOnce({ ok: false });
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "has not expired",
    );
    expect(screen.queryByText("Internal video search")).not.toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
});
test("duration warning continuation uses the resolved URL", async () => {
    duration = 3700;
    metadataError = false;
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(
        await screen.findByRole("button", { name: "Continue anyway" }),
    );
    expect(accept).toHaveBeenCalledWith({
        videoUrl: target,
        transcriptionUrl: null,
    });
});
test.each(["an internal title", "https://www.youtube.com/watch?v=example"])(
    "preserves search for %s",
    async (initial) => {
        render(<Form initial={initial} />);
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        expect(
            await screen.findByText("Internal video search"),
        ).toBeInTheDocument();
        expect(fetch).not.toHaveBeenCalled();
    },
);
