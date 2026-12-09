import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// Isolated rendering tests: no app server, account, credentials or external network.
export default defineConfig({
    testDir: "./playwright/tests",
    testMatch: "generated-html-design.spec.js",
    workers: 1,
    reporter: "list",
    use: {
        browserName: "chromium",
        launchOptions: existsSync(chrome) ? { executablePath: chrome } : {},
    },
});
