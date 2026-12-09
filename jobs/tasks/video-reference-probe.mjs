import {
    probePublicMediaUrl,
    fetchPublicFileBytes,
} from "../../app/api/utils/publicMediaUrlValidation.js";
import { assertMediaGenerationInputs } from "../../src/utils/mediaGenerationValidation.js";

// Read MP4 sample timing with bounded range requests. Missing range support or
// metadata leaves the provider's native validation in place for legacy files.
export async function checkVideoReference(model, url) {
    if (!url?.startsWith("https://")) return;
    const signal = AbortSignal.timeout(6000);
    const probe = await probePublicMediaUrl(url, { signal, includeSize: true });
    if (!probe.ok || !probe.sizeBytes) return;
    const video = { type: "video", sizeBytes: probe.sizeBytes };
    if (model.startsWith("veo-")) {
        const { Input, MP4, CustomSource } = await import("mediabunny");
        let remaining = 2 * 1024 * 1024;
        const source = new CustomSource({
            getSize: () => probe.sizeBytes,
            prefetchProfile: "none",
            read: async (start, end) => {
                const length = end - start;
                remaining -= length;
                if (remaining < 0 || signal.aborted)
                    throw new Error("Video metadata probe limit");
                return fetchPublicFileBytes(probe.url, {
                    signal,
                    maxBytes: length,
                    range: { start, end, size: probe.sizeBytes },
                });
            },
        });
        const input = new Input({ source, formats: [MP4] });
        try {
            const track = await input.getPrimaryVideoTrack();
            if (track) {
                const metrics = await track.computeFrameRateMetrics({
                    targetPacketCount: 256,
                });
                if (metrics.probedPacketCount >= 2)
                    video.frameRate = metrics.underlyingFrameRate;
            }
        } catch {
            // Servers can deny ranges even when the provider can read the file.
        } finally {
            input.dispose();
        }
    }
    assertMediaGenerationInputs({ model, references: [video] });
}
