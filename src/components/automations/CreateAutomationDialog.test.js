import "@testing-library/jest-dom";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import axios from "../../../app/utils/axios-client";
import CreateAutomationDialog from "./CreateAutomationDialog";

jest.mock("../../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("../../App", () => ({
    AuthContext: require("react").createContext({
        user: { personalEntityId: "personal" },
    }),
    CurrentUserContext: require("react").createContext({
        personalEntityId: "personal",
    }),
}));

const mockCreate = jest.fn();
jest.mock("@tanstack/react-query", () => ({
    useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("../../../app/utils/axios-client", () => ({
    post: jest.fn(),
    put: jest.fn(),
}));
beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(global.crypto, "randomUUID", {
        configurable: true,
        value: () => "12345678-fixture",
    });
    axios.post.mockResolvedValue({ data: { taskId: "run" } });
    axios.put.mockResolvedValue({ data: {} });
    mockCreate.mockResolvedValue({ _id: "created", entityId: "noor" });
});
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../hooks/useAutomations", () => ({
    useCreateAutomation: () => ({ mutateAsync: mockCreate, isPending: false }),
    useSuggestAutomation: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock("../../hooks/useColleagues", () => ({
    useAssistant: () => ({}),
    useColleagues: () => ({
        data: [
            { id: "personal", kind: "personal", name: "Assistant" },
            { id: "noor", kind: "colleague", name: "Noor", status: "active" },
        ],
    }),
}));

it("creates the automation for the colleague selected in the dialog", async () => {
    mockCreate.mockResolvedValue({ _id: "created", entityId: "noor" });
    const onCreated = jest.fn();
    render(
        <CreateAutomationDialog
            open
            onOpenChange={() => {}}
            onCreated={onCreated}
        />,
    );
    fireEvent.change(
        screen.getByRole("combobox", { name: "colleagues.assignedTo" }),
        { target: { value: "noor" } },
    );
    fireEvent.change(screen.getByLabelText("taskComposer.what"), {
        target: { value: "Summarize my notes" },
    });
    fireEvent.click(
        screen.getByRole("button", { name: "taskComposer.start", exact: true }),
    );
    await waitFor(() =>
        expect(mockCreate).toHaveBeenCalledWith(
            expect.objectContaining({ entityId: "noor" }),
        ),
    );
    expect(onCreated).toHaveBeenCalledWith(
        { _id: "created", entityId: "noor" },
        { customize: false },
    );
});

it("saving a draft never dispatches or enables a schedule", async () => {
    render(<CreateAutomationDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("taskComposer.what"), {
        target: { value: "Draft this brief" },
    });
    fireEvent.click(
        screen.getByRole("button", { name: "taskComposer.saveDraft" }),
    );
    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: false }),
    );
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.put).not.toHaveBeenCalled();
});
it("retries a failed dispatch from the same saved task", async () => {
    axios.post
        .mockRejectedValueOnce(new Error("Offline"))
        .mockResolvedValueOnce({ data: {} });
    render(<CreateAutomationDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("taskComposer.what"), {
        target: { value: "Research the brief" },
    });
    fireEvent.click(screen.getByRole("button", { name: "taskComposer.start" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "taskComposer.start" }));
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenLastCalledWith(
        "/api/automations/created/run",
        { requestId: "12345678-fixture" },
    );
    expect(axios.post.mock.calls[0][1]).toEqual(axios.post.mock.calls[1][1]);
});
it("recurring tasks are enabled after saving and never run immediately", async () => {
    render(<CreateAutomationDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("taskComposer.what"), {
        target: { value: "Prepare a daily brief" },
    });
    fireEvent.click(
        screen.getByRole("button", {
            name: "taskComposer.repeat",
            exact: true,
        }),
    );
    fireEvent.click(
        screen.getByRole("button", { name: "taskComposer.schedule" }),
    );
    await waitFor(() =>
        expect(axios.put).toHaveBeenCalledWith("/api/automations/created", {
            enabled: true,
        }),
    );
    expect(axios.post).not.toHaveBeenCalled();
});
