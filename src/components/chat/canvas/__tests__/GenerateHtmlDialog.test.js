import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import GenerateHtmlDialog from "../GenerateHtmlDialog";
import { LanguageContext } from "@/src/contexts/LanguageProvider";
import { APPLET_IDEA_RECIPES } from "@/src/content/homePageRecipes";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));

jest.mock("@/src/contexts/LanguageProvider", () => {
    const React = require("react");
    return {
        LanguageContext: React.createContext({
            language: "en",
            direction: "ltr",
        }),
    };
});

describe("GenerateHtmlDialog", () => {
    const originalFetch = global.fetch;

    afterEach(() => {
        global.fetch = originalFetch;
    });

    it("loads personalized applet suggestions and submits on Cmd+Enter", async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                suggestions: [
                    "An interactive cosmic chord studio with ambient light trails",
                    "A bilingual story framing board with drag-and-drop cards",
                ],
            }),
        });

        const onGenerate = jest.fn();
        const onHide = jest.fn();

        render(
            <LanguageContext.Provider
                value={{ language: "en", direction: "ltr" }}
            >
                <GenerateHtmlDialog
                    show={true}
                    onHide={onHide}
                    onGenerate={onGenerate}
                />
            </LanguageContext.Provider>,
        );

        const ideaButton = await screen.findByRole("button", {
            name: "An interactive cosmic chord studio with ambient light trails",
        });
        expect(global.fetch).toHaveBeenCalledWith(
            "/api/home-page-suggestions?scope=applet&language=en",
            expect.objectContaining({ signal: expect.any(Object) }),
        );

        fireEvent.click(ideaButton);
        const textarea = screen.getByRole("textbox");
        expect(textarea).toHaveValue(
            "An interactive cosmic chord studio with ambient light trails",
        );

        fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
        expect(onGenerate).toHaveBeenCalledWith(
            "An interactive cosmic chord studio with ambient light trails",
        );
        expect(onHide).toHaveBeenCalledTimes(1);
    });

    it("falls back to curated creative applet recipes when suggestions fail", async () => {
        global.fetch = jest.fn().mockRejectedValue(new Error("offline"));

        render(
            <GenerateHtmlDialog
                show={true}
                onHide={jest.fn()}
                onGenerate={jest.fn()}
            />,
        );

        expect(
            await screen.findByRole("button", {
                name: APPLET_IDEA_RECIPES[0].prompt,
            }),
        ).toBeInTheDocument();
    });
});
