/** @jest-environment node */
import { load } from "cheerio";
import { applyGeneratedHtmlTheme } from "./generated-html-theme.js";

describe("generated HTML theming", () => {
    test.each(["light", "'light'", '"light"'])(
        "replaces a %s theme and remains idempotent",
        (attribute) => {
            const html = `<html lang="ar" dir="rtl" data-theme=${attribute}><head><style>body { background: ivory; color: black; }</style></head><body class="brand">Report</body></html>`;
            const once = applyGeneratedHtmlTheme(html, "dark");
            const twice = applyGeneratedHtmlTheme(once, "light");
            const $ = load(twice);
            expect($("html").attr("data-theme")).toBe("light");
            expect($("html").attr("dir")).toBe("rtl");
            expect($("#concierge-automation-theme")).toHaveLength(1);
            expect($("body").attr("class")).toBe("brand");
            expect($("head style").last().text()).toBe(
                "body { background: ivory; color: black; }",
            );
            expect(applyGeneratedHtmlTheme(twice, "light")).toBe(twice);
        },
    );

    test("adds a missing head without discarding the authored body", () => {
        const result = applyGeneratedHtmlTheme(
            '<html><body style="color: maroon">Report</body></html>',
            "dark",
        );
        const $ = load(result);
        expect($("head style")).toHaveLength(1);
        expect($("body").css("color")).toBe("maroon");
        expect($("body").text()).toBe("Report");
    });
});
