/**
 * @jest-environment node
 */
import fs from "fs";
import path from "path";

import {
    getTranslationModel,
    normalizeTranslationStrategy,
    TRANSLATION_STRATEGIES,
} from "../src/components/translate/translationConfig";

describe("translation model routing", () => {
    it("keeps the legacy Gemini Flash strategy value but routes to Gemini 3.8 Flash", () => {
        expect(TRANSLATION_STRATEGIES.GEMINI_3_FLASH).toBe("gemini3flash");
        expect(getTranslationModel(TRANSLATION_STRATEGIES.GEMINI_3_FLASH)).toBe(
            "gemini-flash-38-vision",
        );
    });

    it("keeps saved Gemini Pro selections while routing them to Argon", () => {
        expect(normalizeTranslationStrategy("gemini31pro")).toBe("gemini31pro");
        expect(getTranslationModel("gemini31pro")).toBe(
            "gemini-4-argon-vision",
        );
    });

    it("routes the newest Anthropic translation strategy to Claude Sonnet 5", () => {
        expect(TRANSLATION_STRATEGIES.CLAUDE_5_SONNET).toBe("claude5sonnet");
        expect(
            getTranslationModel(TRANSLATION_STRATEGIES.CLAUDE_5_SONNET),
        ).toBe("claude-5-sonnet-vertex");
    });

    it("keeps legacy strategy values normalized to supported defaults", () => {
        expect(normalizeTranslationStrategy("GPT-5.2")).toBe(
            TRANSLATION_STRATEGIES.GPT_55,
        );
        expect(normalizeTranslationStrategy("GPT-4-OMNI")).toBe(
            TRANSLATION_STRATEGIES.GPT_4O_LEGACY,
        );
        expect(normalizeTranslationStrategy("traditional")).toBe(
            TRANSLATION_STRATEGIES.AZURE,
        );
    });

    it("keeps user-facing Gemini Flash labels on 3.8", () => {
        const checkedFiles = [
            "src/components/translate/Translation.js",
            "config/default/locales/en.json",
            "config/default/locales/ar.json",
        ];

        for (const file of checkedFiles) {
            const content = fs.readFileSync(
                path.join(process.cwd(), file),
                "utf8",
            );
            expect(content).toContain("Gemini 3.8 Flash");
            expect(content).not.toContain("Gemini 3 Flash");
        }
    });
});
