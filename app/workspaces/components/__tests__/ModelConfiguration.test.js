import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import ModelConfiguration from "../ModelConfiguration";

jest.mock("../../../../src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../../queries/modelPerformance", () => ({
    useModelPerformance: () => ({ data: {} }),
}));
jest.mock("../../../queries/modelMetadata", () => ({
    useChatModels: () => ({
        data: [
            {
                modelId: "effort-model",
                displayName: "Effort model",
                pickerFeatured: true,
                supportedReasoningEfforts: ["high"],
            },
            {
                modelId: "deepseek-flash",
                displayName: "DeepSeek V4.1 Flash",
                pickerFeatured: false,
                supportedReasoningEfforts: [],
            },
            {
                modelId: "legacy",
                displayName: "Legacy model",
                pickerFeatured: true,
            },
        ],
    }),
}));

test("selects DeepSeek Flash, clears an unsupported effort and retains legacy controls", () => {
    const updateEffort = jest.fn();

    function Editor() {
        const [llm, setLLM] = useState("effort-model");
        const [reasoningEffort, setReasoningEffort] = useState("high");
        return (
            <ModelConfiguration
                llm={llm}
                setLLM={setLLM}
                agentMode
                reasoningEffort={reasoningEffort}
                setReasoningEffort={(value) => {
                    updateEffort(value);
                    setReasoningEffort(value);
                }}
            />
        );
    }

    render(<Editor />);
    expect(
        screen.getByRole("button", { name: "reasoning_effort_level_high" }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(
        screen.getByRole("button", { name: "modelPicker.allModels" }),
    );
    fireEvent.click(
        screen.getByRole("option", { name: /DeepSeek V4.1 Flash/ }),
    );

    expect(screen.getByRole("combobox")).toHaveTextContent(
        "DeepSeek V4.1 Flash",
    );
    expect(screen.queryByText("Reasoning")).not.toBeInTheDocument();
    expect(updateEffort).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: /Legacy model/ }));
    expect(
        screen.getByRole("button", { name: "reasoning_effort_level_low" }),
    ).toBeVisible();
});
