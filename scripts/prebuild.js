import fs from "fs-extra";
import { copyLocaleAssets } from "./locale-assets.mjs";

const copyStaticFiles = (sourceDir, destDir) => {
    if (!fs.existsSync(sourceDir)) {
        return;
    }

    fs.copySync(sourceDir, destDir, { overwrite: true }, function (err) {
        if (err) {
            console.error("An error occurred while copying the folder.");
            return console.error(err);
        }
        console.log("Assets copied successfully.");
    });
};

copyStaticFiles("config/default/public", "public/app");

copyStaticFiles("app.config/public", "public/app");
copyLocaleAssets("config/default/locales", "app.config/locales", "src/locales");
