import { describeMediaGenerationError } from "../mediaGenerationErrors";

import { temporarilyUnavailableMediaProviders } from "../mediaAvailability";

const t = (key) => key;
test("replaces affected provider payment errors with temporary availability guidance", () => {
    const providers = temporarilyUnavailableMediaProviders.splice(
        0,
        temporarilyUnavailableMediaProviders.length,
        "replicate",
    );
    try {
        const result = describeMediaGenerationError(
            {
                model: "replicate-seedance-2.0",
                error: "Request failed with status code 402: insufficient credit",
            },
            t,
        );
        expect(result).toEqual({
            kind: "unavailable",
            title: "mediaAvailability.label",
            message: "mediaAvailability.modelUnavailable",
            details: "",
        });
        expect(
            describeMediaGenerationError(
                {
                    model: "veo-3.1-generate",
                    error: "Request failed with status code 402",
                },
                t,
            ).kind,
        ).toBe("error");
    } finally {
        temporarilyUnavailableMediaProviders.splice(
            0,
            temporarilyUnavailableMediaProviders.length,
            ...providers,
        );
    }
});
test.each([
    "Execution failed for video_seedance: ModelError: The input or output was flagged as sensitive. (E005)",
    { code: "TASK_FAILED", message: "Prediction failed: E005" },
])(
    "explains existing Seedance moderation failures without losing diagnostics",
    (error) => {
        const result = describeMediaGenerationError(
            { model: "replicate-seedance-2.0", error },
            t,
        );
        expect(result.kind).toBe("moderation");
        expect(result.title).toBe("Seedance declined this request");
        expect(result.message).toContain("choose another video model");
        expect(result.details).toContain("E005");
    },
);

test("separates timeouts from provider moderation and storage errors", () => {
    expect(
        describeMediaGenerationError(
            {
                type: "video",
                error: "Operation timed out after 10 minutes of inactivity",
            },
            t,
        ).kind,
    ).toBe("timeout");
    const storage = describeMediaGenerationError(
        {
            type: "video",
            error: {
                code: "ERR_BAD_REQUEST",
                message: "403: Storage access denied",
            },
        },
        t,
    );
    expect(storage.kind).toBe("error");
    expect(storage.message).toBe("403: Storage access denied");
});

test("explains provider throttling on a media item and on a failed task notification", () => {
    const raw =
        "Prediction failed: Service unavailable (E003). Rate exceeded for model.";
    const model = "replicate-gemini-omni-1.1";
    for (const record of [
        {
            type: "video",
            model,
            error: { code: "E003", message: "Rate exceeded for model" },
        },
        { type: "media-generation", status: "failed", statusText: raw },
    ]) {
        expect(describeMediaGenerationError(record, t).message).toBe(
            "mediaAvailability.modelRateLimited",
        );
    }
    expect(
        describeMediaGenerationError(
            { model, error: "Service unavailable (E003)" },
            t,
        ).kind,
    ).toBe("error");
    expect(
        describeMediaGenerationError({ model, error: "Rate exceeded" }, t).kind,
    ).toBe("error");
});
