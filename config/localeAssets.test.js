/** @jest-environment node */
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";
import { copyLocaleAssets } from "../scripts/locale-assets.mjs";

it("keeps new product translations when a tenant supplies older branding copy", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "concierge-locales-"));
    try {
        const defaults = path.join(root, "defaults");
        const overrides = path.join(root, "overrides");
        const destination = path.join(root, "generated");
        for (const locale of ["en", "ar"]) {
            fs.outputJsonSync(path.join(defaults, `${locale}.json`), {
                title: "Default",
                newTask: `${locale} task`,
            });
            fs.outputJsonSync(path.join(overrides, `${locale}.json`), {
                title: "Branded",
                custom: "Tenant only",
            });
        }
        copyLocaleAssets(defaults, overrides, destination);
        for (const locale of ["en", "ar"])
            expect(
                fs.readJsonSync(path.join(destination, `${locale}.json`)),
            ).toEqual({
                title: "Branded",
                newTask: `${locale} task`,
                custom: "Tenant only",
            });
    } finally {
        fs.removeSync(root);
    }
});
