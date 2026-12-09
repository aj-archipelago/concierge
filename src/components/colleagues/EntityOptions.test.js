import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import EntityOptions from "./EntityOptions";
jest.mock("../../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
const mockSave = jest.fn();
jest.mock("../../hooks/useColleagues", () => ({
    useSaveColleague: () => ({ mutateAsync: mockSave }),
}));
jest.mock("../../../app/queries/modelMetadata", () => ({
    useAgentModels: () => ({
        data: [
            { modelId: "a", displayName: "A" },
            {
                modelId: "b",
                displayName: "B",
                supportedReasoningEfforts: ["none", "low"],
            },
        ],
        redirects: {},
    }),
    resolveAgentModelForSend: (id) => id,
}));

const initial = {
    id: "colleague",
    model: "a",
    reasoningEffort: "high",
    memoryLearning: true,
};
const chooseB = () => {
    fireEvent.click(screen.getByLabelText("Model"));
    fireEvent.click(screen.getByRole("option", { name: /B/ }));
};
const saveChanges = () =>
    fireEvent.click(
        screen.getByRole("button", { name: "assistantProfile.save" }),
    );
beforeEach(() => {
    mockSave.mockReset();
});
it("stages model and memory choices until Save and confirms persistence despite stale props", async () => {
    let finish;
    mockSave.mockImplementation(
        () =>
            new Promise((resolve) => {
                finish = resolve;
            }),
    );
    const { rerender } = render(<EntityOptions entity={initial} />);
    expect(
        screen.getByRole("button", { name: "assistantProfile.save" }),
    ).toBeDisabled();
    chooseB();
    fireEvent.click(screen.getByRole("switch"));
    expect(mockSave).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
        "assistantProfile.unsaved",
    );
    saveChanges();
    expect(mockSave).toHaveBeenCalledWith({
        id: "colleague",
        model: "b",
        reasoningEffort: "low",
        memoryLearning: false,
    });
    expect(
        screen.getByRole("button", { name: "assistantProfile.saving" }),
    ).toBeDisabled();
    finish({
        ...initial,
        model: "b",
        reasoningEffort: "low",
        memoryLearning: false,
    });
    await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
            "assistantProfile.saved",
        ),
    );
    rerender(<EntityOptions entity={{ ...initial }} />);
    expect(screen.getByLabelText("Model")).toHaveTextContent("B");
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(
        screen.getByRole("button", { name: "assistantProfile.save" }),
    ).toBeDisabled();
});
it("retains a failed draft for retry and lets the user discard it", async () => {
    mockSave.mockRejectedValue(new Error("network"));
    render(<EntityOptions entity={initial} />);
    chooseB();
    saveChanges();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveTextContent("B");
    expect(
        screen.getByRole("button", { name: "assistantProfile.save" }),
    ).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Model")).toHaveTextContent("A");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockSave).toHaveBeenCalledTimes(1);
});
it("resets drafts when switching assistants and stages an author default with the selected model", async () => {
    const { rerender } = render(<EntityOptions entity={initial} />);
    chooseB();
    rerender(
        <EntityOptions
            entity={{
                ...initial,
                id: "other",
                kind: "colleague",
                editable: true,
            }}
        />,
    );
    expect(screen.getByLabelText("Model")).toHaveTextContent("A");
    chooseB();
    fireEvent.click(
        screen.getByRole("switch", { name: /assistantDirectory.defaultModel/ }),
    );
    expect(mockSave).not.toHaveBeenCalled();
    saveChanges();
    await waitFor(() =>
        expect(mockSave).toHaveBeenCalledWith({
            id: "other",
            model: "b",
            reasoningEffort: "low",
            defaultModel: "b",
        }),
    );
});
it("keeps a local draft while accepting refreshed untouched settings", () => {
    const { rerender } = render(<EntityOptions entity={initial} />);
    chooseB();
    rerender(<EntityOptions entity={{ ...initial, memoryLearning: false }} />);
    expect(screen.getByLabelText("Model")).toHaveTextContent("B");
    expect(screen.getByRole("switch")).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Model")).toHaveTextContent("A");
});

jest.mock("../../../app/queries/modelPerformance", () => ({
    useModelPerformance: () => ({ data: {} }),
}));
