/** @jest-environment node */
import fs from "node:fs";
import vm from "node:vm";
import { parse } from "graphql";

const fields = {
    background: "transparent",
    outputCompression: 70,
    promptUpsampler: "max",
    draft: true,
    webGrounding: false,
    complexity: "low",
    frameCount: 3,
    frameDurationMs: 120,
    svgModel: "gpt-6-astra",
    contextWindow: "10,20,522,532",
    keyframePositions: "first, last",
    multiPrompt: '[{"prompt":"A garden","duration":5}]',
    videoReferenceType: "base",
    keepOriginalSound: false,
    characterOrientation: "video",
    textNormalization: true,
    creativity: 0,
    grain: false,
    grainModel: "grey",
    grainSize: 2,
    grainDensity: 0,
    grainStrength: 0,
    saturation: 0,
};

test("media worker preserves new controls, including explicit false and zero", () => {
    const source = fs.readFileSync(
        "src/utils/mediaGenerationVariables.js",
        "utf8",
    );
    const builder = source.match(
        /function\s+buildMediaVariables\([^)]*\)\s*{[\s\S]*?\n}/,
    )?.[0];
    expect(builder).toBeTruthy();
    const build = vm.runInNewContext(`(${builder})`);
    const result = build(
        "replicate-flux-video-upscale",
        "",
        fields,
        [],
        [],
        [],
        "",
        [],
    );
    for (const [key, value] of Object.entries(fields))
        expect(result[key]).toEqual(value);
});

for (const path of ["jobs/graphql.mjs", "src/graphql.js"]) {
    test(`${path} declares and sends every new media control`, () => {
        const source = fs.readFileSync(path, "utf8");
        const document = parse(
            source.match(/MEDIA_GENERATE\s*=\s*gql`([\s\S]*?)`/)[1],
        );
        const operation = document.definitions.find(
            (node) => node.kind === "OperationDefinition",
        );
        const declared = new Set(
            operation.variableDefinitions.map(
                (node) => node.variable.name.value,
            ),
        );
        const argumentsByName = Object.fromEntries(
            operation.selectionSet.selections[0].arguments.map((node) => [
                node.name.value,
                node.value.name?.value,
            ]),
        );
        for (const key of Object.keys(fields)) {
            expect(declared.has(key)).toBe(true);
            expect(argumentsByName[key]).toBe(key);
        }
    });
}
