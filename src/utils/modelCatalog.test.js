import { pickerModels, resolveCatalogModelId } from "./modelCatalog";
import {
    findAllowedModel,
    normalizeAppletModelMetadata,
} from "../../app/api/applet/model-utils";

test("featured visibility preserves the selected legacy model and the full catalog", () => {
    const models = [
        { modelId: "old", pickerFeatured: false },
        { modelId: "new", pickerFeatured: true },
    ];
    expect(pickerModels(models, "new", false).map((m) => m.modelId)).toEqual([
        "new",
    ]);
    expect(pickerModels(models, "old", false)).toHaveLength(2);
    expect(pickerModels(models, "new", true)).toHaveLength(2);
    expect(models).toHaveLength(2);
});
test("only explicit redirect chains change a saved model; cycles and unknown IDs stay intact", () => {
    expect(resolveCatalogModelId("old", { old: "middle", middle: "new" })).toBe(
        "new",
    );
    expect(resolveCatalogModelId("old", { old: "middle", middle: "old" })).toBe(
        "old",
    );
    expect(resolveCatalogModelId("gpt-old")).toBe("gpt-old");
});
test("applets accept existing redirect chains before validating model access", () => {
    const metadata = normalizeAppletModelMetadata(
        {
            models: [{ modelId: "new", category: "chat" }],
            redirects: { old: "middle", middle: "new" },
        },
        "new",
    );
    expect(findAllowedModel(metadata, "old")?.id).toBe("new");
    expect(findAllowedModel(metadata, "unknown")).toBeNull();
});
