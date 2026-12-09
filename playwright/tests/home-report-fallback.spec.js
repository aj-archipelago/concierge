import { test, expect } from "@playwright/test";

const saved = {
    taskId: "good-report",
    status: "completed",
    hasHtmlOutput: true,
    createdAt: "2026-09-25T12:00:00.000Z",
    updatedAt: "2026-09-25T12:02:00.000Z",
    summary: "The saved report",
};
const variants = [
    { width: 1280, language: "en", theme: "dark" },
    { width: 390, language: "en", theme: "light" },
    { width: 1280, language: "ar", theme: "light" },
    { width: 390, language: "ar", theme: "dark" },
];

for (const variant of variants) {
    test(`saved report survives a failed refresh (${variant.width}, ${variant.language}, ${variant.theme})`, async ({
        page,
        baseURL,
    }, testInfo) => {
        let refresh = 0;
        let activeReads = 0;
        const fetchedReports = [];
        await page.setViewportSize({ width: variant.width, height: 900 });
        await page.context().addCookies(
            ["NEXT_LOCALE", "i18next", "theme"].map((name) => ({
                name,
                value: name === "theme" ? variant.theme : variant.language,
                url: baseURL,
            })),
        );
        await page.addInitScript(() => {
            if (window === window.top)
                localStorage.setItem("cortexWebShowTos", new Date().toString());
        });
        await page.route("**/api/users/me/state", (route) =>
            route.fulfill({
                json: {
                    preferences: {
                        theme: variant.theme,
                        language: variant.language,
                    },
                    toursCompleted: { home: true },
                },
            }),
        );
        await page.route("**/graphql*", (route) =>
            route.fulfill({ json: { data: {} } }),
        );
        await page.route("**/api/automations/automation/run", (route) => {
            refresh += 1;
            return route.fulfill({ json: { taskId: "attempt-" + refresh } });
        });
        await page.route("**/api/users/me/digest", (route) => {
            const newer = {
                ...saved,
                taskId: "new-report",
                updatedAt: "2026-09-25T14:02:00.000Z",
            };
            const latest =
                refresh === 0
                    ? saved
                    : refresh === 1
                      ? {
                            taskId: "failed-attempt",
                            status:
                                activeReads++ === 0 ? "in_progress" : "failed",
                            createdAt: "2026-09-25T13:00:00.000Z",
                        }
                      : newer;
            return route.fulfill({
                json: {
                    _id: "fixture",
                    blocks: [
                        {
                            _id: "report-block",
                            title: "Newswire regression",
                            automationId: "automation",
                            automation: {
                                _id: "automation",
                                name: "Newswire regression",
                                enabled: true,
                            },
                            automationRun: latest,
                            automationReport: refresh > 1 ? newer : saved,
                        },
                    ],
                },
            });
        });
        await page.route(
            "**/api/automations/automation/runs/*/html*",
            (route) => {
                const url = route.request().url();
                fetchedReports.push(url);
                return route.fulfill({
                    contentType: "text/html",
                    body: `<!doctype html><html><head><style>html,body{margin:0;height:100%;font:18px system-ui;background:${variant.theme === "dark" ? "#13283a" : "#e9f3f6"};color:${variant.theme === "dark" ? "#eff8ff" : "#13283a"}}main{padding:24px}h1{font-size:28px}</style></head><body><main><h1>${url.includes("new-report") ? "New report" : "Saved report"}</h1><p>Newswire report remains available.</p><p>التقرير المحفوظ متاح للقراءة.</p></main></body></html>`,
                });
            },
        );
        await page.goto("/home");
        const tile = page
            .getByTestId("home-digest-block")
            .filter({ hasText: "Newswire regression" });
        await expect(tile).toBeVisible({ timeout: 60000 });
        await expect(
            tile
                .frameLocator("iframe")
                .getByRole("heading", { name: "Saved report" }),
        ).toBeVisible();
        const date = tile.locator("time");
        await expect(date).toHaveAttribute("datetime", saved.updatedAt);
        const runNow = variant.language === "ar" ? "تشغيل الآن" : "Run now";
        await tile
            .getByTitle(
                variant.language === "ar" ? "خيارات البطاقة" : "Card options",
            )
            .click();
        await page.getByRole("menuitem", { name: runNow, exact: true }).click();
        await expect(tile.getByRole("status")).toContainText(
            variant.language === "ar"
                ? "فشل آخر تحديث"
                : "Latest refresh failed",
            { timeout: 20000 },
        );
        await expect(
            tile
                .frameLocator("iframe")
                .getByRole("heading", { name: "Saved report" }),
        ).toBeVisible();
        await expect(date).toHaveAttribute("datetime", saved.updatedAt);
        expect(
            fetchedReports.some((url) => url.includes("failed-attempt")),
        ).toBe(false);
        await page.screenshot({
            path: testInfo.outputPath("failed-refresh.png"),
            fullPage: true,
        });
        await page.locator(".Toastify__close-button").click();
        await expect(page.locator(".Toastify__toast")).toHaveCount(0);
        const fullscreen =
            variant.language === "ar"
                ? /ملء الشاشة|فتح التقرير/
                : /Full screen|Open report/;
        await tile.getByTitle(fullscreen).click();
        const dialog = page.getByRole("dialog");
        await expect(
            dialog
                .frameLocator("iframe")
                .getByRole("heading", { name: "Saved report" }),
        ).toBeVisible();
        await expect(dialog.getByRole("status")).toBeVisible();
        await dialog
            .getByRole("button", {
                name: variant.language === "ar" ? "إغلاق" : "Close",
                exact: true,
            })
            .click();
        await tile
            .getByTitle(
                variant.language === "ar" ? "خيارات البطاقة" : "Card options",
            )
            .click();
        await page.getByRole("menuitem", { name: runNow, exact: true }).click();
        await expect(
            tile
                .frameLocator("iframe")
                .getByRole("heading", { name: "New report" }),
        ).toBeVisible();
        await expect(tile.getByRole("status")).toHaveCount(0);
        await expect(date).toHaveAttribute(
            "datetime",
            "2026-09-25T14:02:00.000Z",
        );
    });
}
