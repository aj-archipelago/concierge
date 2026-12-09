/**
 * @jest-environment jsdom
 */

import "@testing-library/jest-dom";
import { render, renderHook } from "@testing-library/react";
import { renderFilePreview, useFilePreview } from "../useFilePreview";

// Avoid pulling in MediaCard -> Layout -> ChatMessage -> react-markdown (ESM)
jest.mock("../MediaCard", () => ({
    ImageWithFallback: function MockImageWithFallback() {
        return null;
    },
}));

describe("useFilePreview", () => {
    describe("extension detection", () => {
        test("should prioritize URL extension over filename for converted files", () => {
            // xlsx converted to csv - URL has .csv, filename has .xlsx
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://examplefiles.blob.core.windows.net/files/converted.csv",
                    "original-file.xlsx",
                ),
            );

            expect(result.current.extension).toBe(".csv");
            expect(result.current.isPreviewable).toBe(true);
        });

        test("should handle URLs with query strings", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://examplefiles.blob.core.windows.net/files/doc.csv?sv=2025&sig=abc",
                    "report.xlsx",
                ),
            );

            expect(result.current.extension).toBe(".csv");
        });

        test("should ignore original mime type when a converted URL provides a better extension", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://examplefiles.blob.core.windows.net/files/doc.csv?sv=2025&sig=abc",
                    "report.xlsx",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                ),
            );

            expect(result.current.extension).toBe(".csv");
            expect(result.current.previewKind).toBe("csv");
        });

        test("should fall back to filename for deployed blob object URLs", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "blob:https://concierge.example.com/ebdcd774-e783-4926-8322-59520a93a977",
                    "CleanShot 2026-05-11 at 20.16.53@2x.png",
                    "image/png",
                ),
            );

            expect(result.current.extension).toBe(".png");
            expect(result.current.previewKind).toBe("image");
            expect(result.current.isImage).toBe(true);
        });

        test("should fall back to filename when src is null", () => {
            const { result } = renderHook(() =>
                useFilePreview(null, "document.pdf"),
            );

            expect(result.current.extension).toBe(".pdf");
            expect(result.current.isPdf).toBe(true);
        });
    });

    describe("file type detection", () => {
        test("should identify images", () => {
            const { result } = renderHook(() =>
                useFilePreview("https://example.com/photo.jpg", "photo.jpg"),
            );

            expect(result.current.isImage).toBe(true);
            expect(result.current.isPreviewable).toBe(true);
        });

        test("should identify videos", () => {
            const { result } = renderHook(() =>
                useFilePreview("https://example.com/video.mp4", "video.mp4"),
            );

            expect(result.current.isVideo).toBe(true);
            expect(result.current.isPreviewable).toBe(true); // videos are previewable
        });

        test("should identify PDFs", () => {
            const { result } = renderHook(() =>
                useFilePreview("https://example.com/doc.pdf", "doc.pdf"),
            );

            expect(result.current.isPdf).toBe(true);
            expect(result.current.isPreviewable).toBe(true);
        });

        test("should identify audio", () => {
            const { result } = renderHook(() =>
                useFilePreview("https://example.com/audio.mp3", "audio.mp3"),
            );

            expect(result.current.isAudio).toBe(true);
        });
    });

    describe("text file previewability", () => {
        const textFileTypes = [
            { ext: ".csv", name: "CSV" },
            { ext: ".json", name: "JSON" },
            { ext: ".md", name: "Markdown" },
            { ext: ".txt", name: "Text" },
            { ext: ".xml", name: "XML" },
            { ext: ".yaml", name: "YAML" },
        ];

        test.each(textFileTypes)(
            "should mark $name files as previewable",
            ({ ext }) => {
                const { result } = renderHook(() =>
                    useFilePreview(
                        `https://example.com/file${ext}`,
                        `file${ext}`,
                    ),
                );

                expect(result.current.isPreviewable).toBe(true);
                expect(result.current.isDoc).toBe(true);
            },
        );

        test("should mark raw docx files as previewable", () => {
            const { result } = renderHook(() =>
                useFilePreview("https://example.com/doc.docx", "doc.docx"),
            );

            expect(result.current.isDoc).toBe(true);
            expect(result.current.isPreviewable).toBe(true);
            expect(result.current.previewKind).toBe("docx");
        });

        test("should mark raw xlsx files as previewable", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://example.com/spreadsheet.xlsx",
                    "spreadsheet.xlsx",
                ),
            );

            expect(result.current.isDoc).toBe(true);
            expect(result.current.isPreviewable).toBe(true);
            expect(result.current.previewKind).toBe("spreadsheet");
        });
    });

    describe("converted file scenarios", () => {
        test("xlsx converted to csv should be previewable as text", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://storage.com/converted.csv",
                    "spreadsheet.xlsx",
                ),
            );

            expect(result.current.extension).toBe(".csv");
            expect(result.current.isPreviewable).toBe(true);
            expect(result.current.previewKind).toBe("csv");
        });

        test("docx converted to md should be previewable as text", () => {
            const { result } = renderHook(() =>
                useFilePreview(
                    "https://storage.com/converted.md",
                    "document.docx",
                ),
            );

            expect(result.current.extension).toBe(".md");
            expect(result.current.isPreviewable).toBe(true);
            expect(result.current.previewKind).toBe("markdown");
        });
    });

    describe("edge cases", () => {
        test("should handle empty inputs", () => {
            const { result } = renderHook(() => useFilePreview(null, null));

            expect(result.current.isImage).toBe(false);
            expect(result.current.isPreviewable).toBe(false);
            expect(result.current.extension).toBe(null);
        });

        test("should handle undefined inputs", () => {
            const { result } = renderHook(() =>
                useFilePreview(undefined, undefined),
            );

            expect(result.current.isPreviewable).toBe(false);
        });

        test("unwraps /api/image-proxy URLs when display filename has no extension", () => {
            const proxied =
                "/api/image-proxy?url=" +
                encodeURIComponent(
                    "https://examplefiles.blob.core.windows.net/cortexfiles/users/u1/collab.png?sig=abc",
                );
            const { result } = renderHook(() =>
                useFilePreview(
                    proxied,
                    "these two guys collaborating in a ultra modern computer 66e2b5fae392",
                ),
            );

            expect(result.current.extension).toBe(".png");
            expect(result.current.isImage).toBe(true);
            expect(result.current.isPreviewable).toBe(true);
        });
    });
});

describe("renderFilePreview", () => {
    test("can render video previews without native controls", () => {
        const { container } = render(
            renderFilePreview({
                src: "https://example.com/video.mp4",
                filename: "video.mp4",
                fileType: { isVideo: true },
                showVideoControls: false,
            }),
        );

        /* eslint-disable testing-library/no-container, testing-library/no-node-access -- HTMLMediaElement controls is not exposed through a reliable testing-library role. */
        const video = container.querySelector("video");
        expect(video).not.toHaveAttribute("controls");
        /* eslint-enable testing-library/no-container, testing-library/no-node-access */
    });

    test("keeps native video controls by default", () => {
        const { container } = render(
            renderFilePreview({
                src: "https://example.com/video.mp4",
                filename: "video.mp4",
                fileType: { isVideo: true },
            }),
        );

        /* eslint-disable testing-library/no-container, testing-library/no-node-access -- HTMLMediaElement controls is not exposed through a reliable testing-library role. */
        const video = container.querySelector("video");
        expect(video).toHaveAttribute("controls");
        /* eslint-enable testing-library/no-container, testing-library/no-node-access */
    });

    test("mutes autoplaying video previews", () => {
        const { container } = render(
            renderFilePreview({
                src: "https://example.com/video.mp4",
                filename: "video.mp4",
                fileType: { isVideo: true },
                autoPlay: true,
            }),
        );

        /* eslint-disable testing-library/no-container, testing-library/no-node-access -- HTMLMediaElement muted is the behavior under test. */
        const video = container.querySelector("video");
        expect(video.muted).toBe(true);
        /* eslint-enable testing-library/no-container, testing-library/no-node-access */
    });
});
