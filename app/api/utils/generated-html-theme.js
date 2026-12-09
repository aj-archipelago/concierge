import { load } from "cheerio";
import { GENERATED_HTML_BASE_CSS } from "../../../src/utils/generatedHtmlTheme.js";

// This is a presentation transform, not a sanitizer. Callers sanitize generated
// HTML before it reaches the report viewer. Parse elements rather than removing
// HTML with regexes, including when replacing our own previously injected style.
export function applyGeneratedHtmlTheme(html, theme = "light") {
    const $ = load(String(html || ""));
    $("style#concierge-automation-theme").remove();
    $("html").attr("data-theme", theme === "dark" ? "dark" : "light");
    // Register the base layer before authored layers, including Tailwind.
    $("head").prepend(
        `<style id="concierge-automation-theme">${GENERATED_HTML_BASE_CSS}</style>`,
    );
    return $.html();
}
