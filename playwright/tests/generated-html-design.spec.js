import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { applyGeneratedHtmlTheme } from "../../app/api/utils/generated-html-theme.js";

const moduleNames = ["themeUtils", "generatedHtmlTheme"];

test.beforeEach(async ({ page }) => {
    await page.route("**/*", async (route) => {
        const path = new URL(route.request().url()).pathname;
        const name = moduleNames.find((name) => path === `/${name}.js`);
        await route.fulfill({
            contentType: name ? "text/javascript" : "text/html",
            body: name
                ? await readFile(
                      new URL(`../../src/utils/${name}.js`, import.meta.url),
                      "utf8",
                  )
                : "<!doctype html><html><head></head><body></body></html>",
        });
    });
    await page.goto("https://concierge.test/");
});

async function render(page, html, theme, surface, language = "en") {
    if (surface === "report") {
        await page.setContent(applyGeneratedHtmlTheme(html, theme));
        return;
    }
    const output = await page.evaluate(
        async ({ html, theme, surface, language }) => {
            const { generateFilteredSandboxHtml } = await import(
                "/themeUtils.js"
            );
            return generateFilteredSandboxHtml(html, theme, {
                language,
                includeRuntimeScripts: false,
            });
        },
        { html, theme, surface, language },
    );
    await page.setContent(output);
}

for (const surface of ["report", "canvas"]) {
    for (const theme of ["light", "dark"]) {
        test(`${surface} ${theme}: preserves a fixed branded template and CSS layers`, async ({
            page,
        }) => {
            await page.setViewportSize({ width: 360, height: 740 });
            await page.emulateMedia({
                colorScheme: theme === "light" ? "dark" : "light",
            });
            const html = `<!doctype html><html class="brand" style="--ink:#253321"><head><style>
              @layer theme, base, components, utilities;
              @layer utilities { .sheet { background:#fcf5e5; color:var(--ink); padding:24px; } }
              .brand h1 { font: 28px Georgia, serif; color:var(--ink); }
              .brand a { color:#9f3523; }
              article, aside, section, table, pre, code, .card { background:#e3ead8; color:#253321; }
              html { color-scheme:light; }
            </style></head><body class="sheet" id="report"><h1>Field notes</h1><article>Article</article><aside>Aside</aside><section>Section</section><table><tr><td>Table</td></tr></table><pre>Code</pre><code>Inline</code><div class="card">Card</div><a href="#report">Source</a></body></html>`;
            await render(page, html, theme, surface);
            await expect(page.locator("body")).toHaveCSS(
                "background-color",
                "rgb(252, 245, 229)",
            );
            await expect(page.locator("body")).toHaveCSS(
                "color",
                "rgb(37, 51, 33)",
            );
            await expect(page.locator("body")).toHaveCSS("padding", "24px");
            await expect(page.locator("h1")).toHaveCSS("font-size", "28px");
            await expect(page.locator("a")).toHaveCSS(
                "color",
                "rgb(159, 53, 35)",
            );
            for (const selector of [
                "article",
                "aside",
                "section",
                "table",
                "pre",
                "code",
                ".card",
            ]) {
                await expect(page.locator(selector)).toHaveCSS(
                    "background-color",
                    "rgb(227, 234, 216)",
                );
            }
            await expect(page.locator("html")).toHaveCSS(
                "color-scheme",
                "light",
            );
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(360);
        });

        test(`${surface} ${theme}: unstyled content follows the host rather than OS theme`, async ({
            page,
        }) => {
            await page.emulateMedia({
                colorScheme: theme === "light" ? "dark" : "light",
            });
            await render(
                page,
                "<html><head></head><body><h1>Briefing</h1><p>Readable content</p></body></html>",
                theme,
                surface,
            );
            await expect(page.locator("body")).toHaveCSS(
                "background-color",
                theme === "dark" ? "rgb(31, 41, 55)" : "rgb(255, 255, 255)",
            );
            await expect(page.locator("body")).toHaveCSS(
                "color",
                theme === "dark" ? "rgb(243, 244, 246)" : "rgb(17, 24, 39)",
            );
        });
    }

    test(`${surface}: authored responsive Arabic layout keeps its direction and fits a narrow frame`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        await render(
            page,
            `<html lang="ar" dir="rtl"><head><style>
          body { margin:0; padding:20px; box-sizing:border-box; }
          main { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr)); gap:20px; }
          h1 { font-size:28px; overflow-wrap:anywhere; }
          section { min-width:0; border-inline-start:3px solid #036aa1; padding-inline-start:16px; }
          button { min-height:40px; }
        </style></head><body><h1>موجز الأخبار والتطورات التقنية لهذا الصباح</h1><main><section><h2>الأخبار الرئيسية</h2><p>نص عربي واضح للقراءة ضمن اللوحة.</p><button>اقرأ المزيد</button></section><section><h2>المصادر</h2><p>تفاصيل التقرير</p></section></main></body></html>`,
            "dark",
            surface,
            "ar",
        );
        await expect(page.locator("body")).toHaveCSS("direction", "rtl");
        await expect(page.locator("section").first()).toHaveCSS(
            "border-right-width",
            "3px",
        );
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(360);
        await expect(page.getByRole("button")).toBeInViewport();
    });
}

for (const [theme, background] of [
    ["dark", [24, 32, 48]],
    ["light", [232, 224, 210]],
]) {
    test(`InspectCanvas captures the rendered iframe background in ${theme} mode`, async ({
        page,
    }) => {
        const moduleSource = await readFile(
            new URL("../../app/chat/canvasTools.js", import.meta.url),
            "utf8",
        );
        await page.route("**/canvas-tools.js", (route) =>
            route.fulfill({
                contentType: "text/javascript",
                body: moduleSource,
            }),
        );
        await page.route("**/canvas-renderer.js", (route) =>
            route.fulfill({
                contentType: "text/javascript",
                body: "export default window.html2canvas;",
            }),
        );
        await page.setContent(
            '<script type="importmap">{"imports":{"html2canvas":"/canvas-renderer.js"}}</script><section data-tab-id="result"><iframe width="300" height="180"></iframe></section>',
        );
        await page.addScriptTag({
            path: "node_modules/html2canvas/dist/html2canvas.min.js",
        });
        await page.evaluate((rgb) => {
            const doc = document.querySelector("iframe").contentDocument;
            doc.documentElement.dir = "rtl";
            doc.documentElement.style.backgroundColor = `rgb(${rgb.join(",")})`;
            doc.body.innerHTML = "<h1>تقرير</h1>";
        }, background);
        const framePixels = await page.locator("iframe").screenshot();
        const comparison = await page.evaluate(async (png) => {
            const { handleInspectCanvas } = await import("/canvas-tools.js");
            const result = await handleInspectCanvas(
                {},
                {
                    getActiveTabId: () => "result",
                    getActiveTabContent: () => ({ type: "html" }),
                },
            );
            const sample = async (uri) => {
                const image = new Image();
                image.src = uri;
                await image.decode();
                const canvas = document.createElement("canvas");
                canvas.width = image.width;
                canvas.height = image.height;
                const context = canvas.getContext("2d");
                context.drawImage(image, 0, 0);
                return Array.from(
                    context.getImageData(20, 90, 1, 1).data,
                ).slice(0, 3);
            };
            return Promise.all([
                sample("data:image/png;base64," + png),
                sample(
                    "data:image/jpeg;base64," + result.data.screenshot.base64,
                ),
            ]);
        }, framePixels.toString("base64"));
        expect(comparison[0]).toEqual(background);
        comparison[1].forEach((channel, i) =>
            expect(Math.abs(channel - comparison[0][i])).toBeLessThanOrEqual(4),
        );
    });
}
