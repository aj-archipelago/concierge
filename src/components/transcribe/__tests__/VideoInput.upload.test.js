/** @jest-environment jsdom */
import React from "react";
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
import VideoInput from "../VideoInput";
import { getVideoDuration } from "../../../utils/mediaUtils";
import { uploadFileToMediaHelper } from "../../../utils/fileUploadUtils";

jest.mock("../../../App", () => {
    const React = require("react");
    return {
        ServerContext: React.createContext({
            serverUrl: "https://concierge.test",
        }),
        AuthContext: React.createContext({ user: { contextId: "test-owner" } }),
    };
});
jest.mock("../../../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("../../../../config", () => ({
    __esModule: true,
    default: { endpoints: { mediaHelper: (url) => `${url}/media-helper` } },
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../VideoSelector", () => ({
    __esModule: true,
    default: () => null,
}));
jest.mock("../../../utils/fileUploadUtils", () => ({
    uploadFileToMediaHelper: jest.fn(),
}));
jest.mock("../../../utils/mediaUtils", () => ({
    ...jest.requireActual("../../../utils/mediaUtils"),
    getVideoDuration: jest.fn().mockResolvedValue(35),
}));
const file = new File(["synthetic media"], "تقرير.mp4", { type: "video/mp4" });
const mount = () =>
    render(
        <VideoInput
            url=""
            setUrl={jest.fn()}
            setVideoInformation={jest.fn()}
        />,
    );
const choose = (input = screen.getByLabelText("Choose a file")) =>
    fireEvent.change(input, { target: { files: [file] } });

beforeEach(() => jest.clearAllMocks());

test("same-name uploads in separate tabs have separate destinations and keep their owner and original file", async () => {
    const pending = [];
    uploadFileToMediaHelper.mockImplementation(
        () => new Promise((resolve) => pending.push(resolve)),
    );
    mount();
    mount();
    const inputs = screen.getAllByLabelText("Choose a file");
    choose(inputs[0]);
    choose(inputs[1]);
    await waitFor(() =>
        expect(uploadFileToMediaHelper).toHaveBeenCalledTimes(2),
    );
    const calls = uploadFileToMediaHelper.mock.calls;
    expect(calls[0][0]).toBe(file);
    expect(calls[1][0]).toBe(file);
    expect(calls[0][1].storageTarget).toEqual(calls[1][1].storageTarget);
    expect(calls[0][1].storageTarget).toEqual(
        expect.objectContaining({ userContextId: "test-owner" }),
    );
    for (const [, options] of calls)
        expect(options.subPath).toMatch(/^transcriptions\/[0-9a-f-]{36}$/);
    expect(calls[0][1].subPath).not.toBe(calls[1][1].subPath);
    await act(async () =>
        pending.forEach((resolve) =>
            resolve({ url: "https://storage.test/video" }),
        ),
    );
});

test("retry after an upload error uses a fresh destination even if the first request is still finishing upstream", async () => {
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
    uploadFileToMediaHelper
        .mockRejectedValueOnce(
            Object.assign(new Error("Upload failed"), { status: 403 }),
        )
        .mockResolvedValueOnce({ url: "https://storage.test/retry" });
    mount();
    choose();
    await screen.findByText("Upload failed");
    choose();
    await waitFor(() =>
        expect(uploadFileToMediaHelper).toHaveBeenCalledTimes(2),
    );
    expect(uploadFileToMediaHelper.mock.calls[0][1].subPath).not.toBe(
        uploadFileToMediaHelper.mock.calls[1][1].subPath,
    );
    errorLog.mockRestore();
});

test("closing during media inspection prevents a late upload", async () => {
    let finishInspection;
    getVideoDuration.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                finishInspection = resolve;
            }),
    );
    const view = mount();
    choose();
    view.unmount();
    await act(async () => finishInspection(35));
    expect(uploadFileToMediaHelper).not.toHaveBeenCalled();
});
