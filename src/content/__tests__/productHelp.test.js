import {
    readProductHelp,
    PRODUCT_AREAS,
    PRODUCT_HELP_VERSION,
} from "../productHelp";
test.each(["en", "ar"])(
    "shared help is localized and versioned in %s",
    (locale) => {
        const result = readProductHelp({ locale });
        expect(result.version).toBe(PRODUCT_HELP_VERSION);
        expect(result.entries).toHaveLength(11);
        expect(
            readProductHelp({ topic: "task_api", locale }).entries[0].route,
        ).toBe("/tasks");
        for (const entry of result.entries) {
            expect(
                PRODUCT_AREAS.some((area) => area.path === entry.route),
            ).toBe(true);
            expect(entry.help).toMatch(/^\/help\/guides\//);
            expect(entry.text).not.toContain("�");
        }
        expect(
            readProductHelp({ topic: "start", locale }).entries,
        ).toHaveLength(1);
    },
);
