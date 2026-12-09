/** @jest-environment node */
import handler from "../media-generation.mjs";
import User from "../../../app/api/models/user.mjs";
import { authorizedMediaFetch } from "../../../app/api/utils/cfh-client.mjs";
import { checkVideoReference } from "../video-reference-probe.mjs";
jest.mock("../../graphql.mjs", () => ({
    MEDIA_GENERATE: "generate",
    SYS_MODEL_METADATA: "metadata",
}));
jest.mock("../../../app/api/models/user.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn() },
}));
jest.mock("../../../app/api/utils/cfh-client.mjs", () => ({
    authorizedMediaFetch: jest.fn(),
}));
jest.mock("../video-reference-probe.mjs", () => ({
    checkVideoReference: jest.fn(),
}));
it("checks the owner's signed HTTPS video while preserving the provider's GCS reference", async () => {
    const original = process.env.CORTEX_MEDIA_API_URL;
    process.env.CORTEX_MEDIA_API_URL = "https://files.example/api";
    try {
        const signed = "https://files.example/clip.mp4?sig=a%2Bb",
            gcs = "gs://fixture/clip.mp4";
        const model = "veo-3.1-generate";
        User.findById.mockReturnValue({
            select: () => ({ lean: async () => ({ contextId: "owner" }) }),
        });
        authorizedMediaFetch.mockResolvedValue({
            ok: true,
            json: async () => ({ shortLivedUrl: signed, gcs }),
        });
        const query = jest
            .fn()
            .mockResolvedValueOnce({
                data: {
                    sys_model_metadata: {
                        result: JSON.stringify({
                            models: [
                                { modelId: model, preferredUrlFormat: "gcs" },
                            ],
                        }),
                    },
                },
            })
            .mockResolvedValue({
                data: { media_generate: { result: "request-id" } },
            });
        const data = {
            taskId: "task",
            userId: "user",
            metadata: {
                model,
                contextId: "wrong",
                outputType: "video",
                prompt: "Extend",
                inputVideoUrl: gcs,
                inputVideoBlobPath: "files/clip.mp4",
            },
        };
        await handler.startRequest({ data, client: { query } });
        expect(checkVideoReference).toHaveBeenCalledWith(model, signed);
        expect(authorizedMediaFetch).toHaveBeenCalledTimes(1);
        expect(
            new URL(authorizedMediaFetch.mock.calls[0][0]).searchParams.get(
                "contextId",
            ),
        ).toBe("owner");
        expect(JSON.stringify(query.mock.calls.at(-1)[0].variables)).toContain(
            gcs,
        );
    } finally {
        if (original === undefined) delete process.env.CORTEX_MEDIA_API_URL;
        else process.env.CORTEX_MEDIA_API_URL = original;
    }
});
