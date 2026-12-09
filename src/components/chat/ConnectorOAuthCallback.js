"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { LanguageContext } from "../../contexts/LanguageProvider";
import { googleDriveAppPath } from "../../utils/googleDrivePaths";

function postResult(message) {
    if (typeof BroadcastChannel !== "undefined") {
        try {
            const channel = new BroadcastChannel("mcp-oauth");
            channel.postMessage(message);
            channel.close();
        } catch {
            /* Parent also refreshes on focus. */
        }
    }
    if (window.opener)
        window.opener.postMessage(message, window.location.origin);
}

export default function ConnectorOAuthCallback({ provider }) {
    const params = useSearchParams();
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const started = useRef(false);
    const [status, setStatus] = useState("connector_finishing_signin");
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        (async () => {
            const code = params.get("code");
            const state = params.get("state");
            if (params.get("error") === "access_denied")
                throw new Error("Authorization was denied");
            if (params.get("error") || !code || !state)
                throw new Error("connector_connection_failed");
            const response = await fetch(
                googleDriveAppPath(`/api/auth/${provider}/exchange`),
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        code,
                        state,
                        redirectUri: `${window.location.origin}${googleDriveAppPath(`/code/${provider}`)}`,
                    }),
                },
            );
            const result = await response.json();
            if (!response.ok || !result.success)
                throw new Error(result.error || "connector_connection_failed");
            setStatus("connector_signin_complete");
            const message = {
                type: `${result.serverId || provider}-oauth-complete`,
                success: true,
                state,
            };
            postResult(message);
            window.close();
        })().catch((error) => {
            setStatus(error.message);
            postResult({
                type: `${provider}-oauth-complete`,
                success: false,
                state: params.get("state"),
                error: error.message,
            });
        });
    }, [params, provider]);
    return (
        <main
            dir={direction}
            className="mx-auto max-w-lg space-y-4 p-6 text-gray-900 dark:text-gray-100"
        >
            <h1 className="text-lg font-semibold">{t("Connectors")}</h1>
            <p role="status">
                {t(status, { defaultValue: t("connector_connection_failed") })}
            </p>
            <Link
                href="/connectors"
                className="inline-flex min-h-10 items-center text-blue-700 underline dark:text-blue-300"
            >
                {t("connector_back")}
            </Link>
        </main>
    );
}
