import ar from "../../config/default/locales/ar.json";
import en from "../../config/default/locales/en.json";
import {
    getReasoningEffortLevelsForModel,
    normalizeReasoningEffortForModel,
    REASONING_EFFORT_LEVELS,
    reasoningEffortLevelLabelKey,
} from "../utils/reasoningEffortI18n";

describe("reasoningEffortI18n", () => {
    it("emits keys present in en and ar locale files", () => {
        const keys = [
            "Reasoning",
            "Reasoning Effort",
            "thinkingControl.label",
            "thinkingControl.settings",
            "thinkingControl.choose",
            "thinkingControl.hint",
            "thinkingControl.fixed",
            ...REASONING_EFFORT_LEVELS.map((l) =>
                reasoningEffortLevelLabelKey(l),
            ),
        ];
        for (const key of keys) {
            expect(typeof en[key]).toBe("string");
            expect(en[key].length).toBeGreaterThan(0);
            expect(typeof ar[key]).toBe("string");
            expect(ar[key].length).toBeGreaterThan(0);
        }
    });

    it("uses the global effort list when model metadata does not restrict it", () => {
        expect(getReasoningEffortLevelsForModel({})).toEqual(
            REASONING_EFFORT_LEVELS,
        );
        expect(normalizeReasoningEffortForModel({}, "high")).toBe("high");
    });

    it("uses model-specific reasoning effort metadata when present", () => {
        const model = { supportedReasoningEfforts: ["medium"] };

        expect(getReasoningEffortLevelsForModel(model)).toEqual(["medium"]);
        expect(normalizeReasoningEffortForModel(model, "none")).toBe("medium");
        expect(normalizeReasoningEffortForModel(model, "medium")).toBe(
            "medium",
        );
    });

    it("deduplicates model metadata and preserves configured order", () => {
        const model = {
            supportedReasoningEfforts: ["high", "medium", "high", "low"],
        };

        expect(getReasoningEffortLevelsForModel(model)).toEqual([
            "high",
            "medium",
            "low",
        ]);
    });
});

it("preserves every configured level and maps requests above a model's ceiling", () => {
    const six = {
        supportedReasoningEfforts: [
            "none",
            "low",
            "medium",
            "high",
            "xhigh",
            "max",
            "ultra",
        ],
    };
    expect(getReasoningEffortLevelsForModel(six)).toEqual(
        six.supportedReasoningEfforts,
    );
    for (const level of six.supportedReasoningEfforts)
        expect(normalizeReasoningEffortForModel(six, level)).toBe(level);
    const capped = {
        supportedReasoningEfforts: ["low", "medium", "high"],
        reasoningEffortMap: { xhigh: "high" },
    };
    expect(normalizeReasoningEffortForModel(capped, "xhigh")).toBe("high");
    expect(normalizeReasoningEffortForModel(capped, "max")).toBe("high");
    expect(normalizeReasoningEffortForModel(undefined, "max")).toBe("max");
    expect(
        normalizeReasoningEffortForModel(
            { supportedReasoningEfforts: [] },
            "max",
        ),
    ).toBeNull();
});

it("localizes the new familiar levels in English and Arabic", () => {
    for (const value of ["minimal", "xhigh", "max"]) {
        expect(en[reasoningEffortLevelLabelKey(value)]).toBeTruthy();
        expect(ar[reasoningEffortLevelLabelKey(value)]).toBeTruthy();
    }
});
