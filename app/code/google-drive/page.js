"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { chooseGoogleDriveFiles } from "../../../src/utils/googleDrivePicker.js";
import { googleDriveAppPath } from "../../../src/utils/googleDrivePaths";

function announce() {
    if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("mcp-oauth");
        channel.postMessage({
            type: "google-drive-oauth-complete",
            success: true,
        });
        channel.close();
    }
}

function GoogleDriveCallback() {
    const params = useSearchParams();
    const { t, i18n } = useTranslation();
    const started = useRef(false);
    const [status, setStatus] = useState("google_connecting");
    const [error, setError] = useState(null);
    const [canChoose, setCanChoose] = useState(false);
    const [busy, setBusy] = useState(false);

    const choose = async () => {
        setBusy(true);
        setError(null);
        try {
            await chooseGoogleDriveFiles({ locale: i18n.language });
            announce();
            setStatus("google_connection_ready");
            window.close();
        } catch (error) {
            setError(error.message);
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (started.current) return;
        started.current = true;
        const connect = async () => {
            if (params.get("error"))
                throw new Error("google_authorization_cancelled");
            if (params.has("start")) {
                const response = await fetch(
                    googleDriveAppPath("/api/connectors/google/authorize"),
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ mode: params.get("start") }),
                    },
                );
                const result = await response.json();
                if (!response.ok) throw new Error(result.error);
                window.location.replace(result.authorizeUrl);
                return;
            }
            if (params.has("code")) {
                const response = await fetch(
                    googleDriveAppPath("/api/connectors/google/callback"),
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            code: params.get("code"),
                            state: params.get("state"),
                        }),
                    },
                );
                const result = await response.json();
                // Remove the one-use OAuth code from this window's history.
                window.history.replaceState({}, "", window.location.pathname);
                if (!response.ok) throw new Error(result.error);
                announce();
                setStatus("google_connection_ready");
                if (!result.pickerEnabled) return;
            } else if (!params.has("pick"))
                throw new Error("google_invalid_callback");
            setCanChoose(true);
            setStatus("google_choose_documents");
        };
        connect().catch((error) =>
            setError(error.message || "google_authorization_failed"),
        );
    }, [params]);

    return (
        <main
            dir={i18n.language?.startsWith("ar") ? "rtl" : "ltr"}
            className="flex min-h-screen items-center justify-center bg-gray-50 p-6 text-gray-900 dark:bg-gray-950 dark:text-gray-100"
        >
            <div className="w-full max-w-md space-y-5 rounded-2xl border border-gray-200 bg-white p-6 text-start dark:border-gray-700 dark:bg-gray-900">
                <h1 className="text-xl font-semibold">
                    {t("google_drive_title")}
                </h1>
                <p aria-live="polite">{t(status)}</p>
                {error && (
                    <p
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-300"
                    >
                        {t(error, {
                            defaultValue: t("google_temporarily_unavailable"),
                        })}
                    </p>
                )}
                {canChoose && (
                    <>
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                            {t("google_selection_help")}
                        </p>
                        <button
                            disabled={busy}
                            onClick={choose}
                            className="min-h-10 rounded-lg bg-blue-700 px-4 py-2 text-white disabled:opacity-50 dark:bg-blue-500"
                        >
                            {t(busy ? "Loading..." : "google_choose_documents")}
                        </button>
                    </>
                )}
                <a
                    href={googleDriveAppPath("/connectors")}
                    onClick={announce}
                    className="flex min-h-10 items-center text-sm text-blue-700 underline dark:text-blue-300"
                >
                    {t("google_return_to_concierge")}
                </a>
            </div>
        </main>
    );
}

export default function GoogleDrivePage() {
    return (
        <Suspense>
            <GoogleDriveCallback />
        </Suspense>
    );
}
