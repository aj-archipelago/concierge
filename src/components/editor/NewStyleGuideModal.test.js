import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import NewStyleGuideModal from "./NewStyleGuideModal";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../../app/queries/modelMetadata", () => ({
    useChatModels: () => ({
        data: [
            {
                modelId: "deepseek-flash",
                displayName: "DeepSeek V4.1 Flash",
                supportedReasoningEfforts: [],
            },
        ],
    }),
    resolveModelId: () => "deepseek-flash",
}));

test("offers agent mode without a Reasoning control for DeepSeek Flash", () => {
    const fetchSpy = jest
        .spyOn(global, "fetch")
        .mockResolvedValue({ ok: false });
    try {
        render(<NewStyleGuideModal text="A short news story" />);
        expect(screen.getByRole("combobox")).toHaveTextContent(
            "DeepSeek V4.1 Flash",
        );
        fireEvent.click(screen.getByRole("checkbox", { name: "Agent Mode" }));
        expect(
            screen.getByRole("checkbox", { name: "Agent Mode" }),
        ).toBeChecked();
        expect(screen.queryByText("Reasoning")).not.toBeInTheDocument();
    } finally {
        fetchSpy.mockRestore();
    }
});
