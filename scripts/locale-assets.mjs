import fs from "fs-extra";
import path from "node:path";

// Tenant translations override individual keys, while new product copy keeps
// its default translation until the tenant supplies its own wording.
export function copyLocaleAssets(defaultsDir, overridesDir, destinationDir) {
    const locales = new Set(
        [defaultsDir, overridesDir].flatMap((directory) =>
            fs.existsSync(directory)
                ? fs
                      .readdirSync(directory)
                      .filter((name) => name.endsWith(".json"))
                : [],
        ),
    );
    fs.ensureDirSync(destinationDir);
    for (const name of locales) {
        const read = (directory) => {
            const file = path.join(directory, name);
            return fs.existsSync(file) ? fs.readJsonSync(file) : {};
        };
        fs.writeJsonSync(
            path.join(destinationDir, name),
            {
                ...read(defaultsDir),
                ...read(overridesDir),
            },
            { spaces: 4 },
        );
    }
}
