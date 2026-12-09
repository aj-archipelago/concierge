import { googleDriveAppPath } from "./googleDrivePaths";

let pickerLoader;

function loadPicker() {
    if (window.google?.picker) return Promise.resolve(window.google.picker);
    if (pickerLoader) return pickerLoader;
    pickerLoader = new Promise((resolve, reject) => {
        const initialize = () =>
            window.gapi.load("picker", {
                callback: () => resolve(window.google.picker),
                onerror: () => reject(new Error("google_picker_load_failed")),
                timeout: 15000,
                ontimeout: () => reject(new Error("google_picker_load_failed")),
            });
        if (window.gapi) {
            initialize();
            return;
        }
        const script = document.createElement("script");
        script.src = "https://apis.google.com/js/api.js";
        script.async = true;
        script.onload = initialize;
        script.onerror = () => {
            script.remove();
            reject(new Error("google_picker_load_failed"));
        };
        document.head.appendChild(script);
    }).catch((error) => {
        pickerLoader = undefined;
        throw error;
    });
    return pickerLoader;
}

export async function chooseGoogleDriveFiles({ locale = "en" } = {}) {
    const response = await fetch(googleDriveAppPath("/api/connectors/google"), {
        method: "POST",
    });
    const config = await response.json();
    if (!response.ok)
        throw new Error(config.error || "google_picker_load_failed");
    const api = await loadPicker();
    return new Promise((resolve, reject) => {
        let picker;
        const finish = (value) => {
            picker?.dispose();
            resolve(value);
        };
        picker = new api.PickerBuilder()
            .setAppId(config.appId)
            .setDeveloperKey(config.developerKey)
            .setOAuthToken(config.accessToken)
            .setOrigin(window.location.origin)
            .setLocale(locale.startsWith("ar") ? "ar" : "en")
            .enableFeature(api.Feature.MULTISELECT_ENABLED)
            .addView(
                new api.DocsView()
                    .setIncludeFolders(true)
                    .setSelectFolderEnabled(true),
            )
            .setCallback(async (data) => {
                if (data.action === api.Action.CANCEL) {
                    finish(false);
                    return;
                }
                if (data.action !== api.Action.PICKED) return;
                try {
                    const saved = await fetch(
                        googleDriveAppPath("/api/connectors/google"),
                        {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                action: "select",
                                fileIds: data.docs.map((doc) => doc.id),
                            }),
                        },
                    );
                    const result = await saved.json();
                    if (!saved.ok)
                        throw new Error(
                            result.error || "google_selection_failed",
                        );
                    finish(true);
                } catch (error) {
                    picker?.dispose();
                    reject(error);
                }
            })
            .build();
        picker.setVisible(true);
    });
}
