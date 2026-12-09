"use client";

import { Suspense, useContext, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { MCP_PRESETS } from "../../../src/utils/mcpPresets";
import { LanguageContext } from "../../../src/contexts/LanguageProvider";
import { googleDriveAppPath } from "../../../src/utils/googleDrivePaths";

function Authorize() {
    const params = useSearchParams();
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const started = useRef(false);
    const [error, setError] = useState(null);
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        (async () => {
            const id = params.get("provider");
            const preset = MCP_PRESETS[id];
            const serverId = params.get("serverId");
            if (id !== "custom" && !preset)
                throw new Error("connector_connection_failed");
            if (preset?.oauthUrl) {
                window.location.replace(googleDriveAppPath(preset.oauthUrl));
                return;
            }
            if (id === "custom" && params.get("wait") === "1") {
                // The popup opens during the user's click, before the new server
                // has finished saving in the parent window.
                let ready = false;
                for (let attempt = 0; attempt < 30; attempt++) {
                    const response = await fetch(
                        googleDriveAppPath(
                            `/api/users/me/mcp-servers/${encodeURIComponent(serverId)}`,
                        ),
                    );
                    if (response.ok) {
                        ready = true;
                        break;
                    }
                    if (response.status !== 404) break;
                    await new Promise((resolve) => setTimeout(resolve, 300));
                }
                if (!ready) throw new Error("connector_connection_failed");
            }
            const response = await fetch(
                googleDriveAppPath(
                    preset?.mcpOAuthInit || "/api/auth/mcp/init",
                ),
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        redirectUri: `${window.location.origin}${googleDriveAppPath(preset?.mcpOAuthRedirect || "/code/mcp")}`,
                        ...(id === "custom" ? { serverId } : {}),
                    }),
                },
            );
            const result = await response.json();
            if (!response.ok || !result.authorizeUrl)
                throw new Error(result.error || "connector_connection_failed");
            const url = new URL(result.authorizeUrl);
            if (url.protocol !== "https:")
                throw new Error("connector_connection_failed");
            window.location.replace(url.href);
        })().catch((error) => setError(error.message));
    }, [params]);
    return (
        <main
            dir={direction}
            className="mx-auto max-w-lg space-y-4 p-6 text-gray-900 dark:text-gray-100"
        >
            <h1 className="text-lg font-semibold">{t("Connectors")}</h1>
            <p role={error ? "alert" : "status"}>
                {t(error || "connector_opening_signin", {
                    defaultValue: t("connector_connection_failed"),
                })}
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
export default function AuthorizePage() {
    return (
        <Suspense>
            <Authorize />
        </Suspense>
    );
}
