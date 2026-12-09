"use client";

import ConnectorCard from "./ConnectorCard";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { googleDriveAppPath } from "../../utils/googleDrivePaths";
import {
    ChevronDown,
    ExternalLink,
    FileText,
    RefreshCw,
    Settings2,
    Trash2,
} from "lucide-react";

const control =
    "min-h-10 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 disabled:opacity-50";
const popup = (path) =>
    window.open(
        googleDriveAppPath(path),
        "_blank",
        "width=760,height=760,noopener,noreferrer",
    );

export default function GoogleDriveConnection({ autoFetch = true }) {
    const { t } = useTranslation();
    const [connection, setConnection] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [assistants, setAssistants] = useState([]);
    const [query, setQuery] = useState("");
    const [activity, setActivity] = useState([]);
    const refresh = useCallback(async () => {
        try {
            const response = await fetch(
                googleDriveAppPath("/api/connectors/google"),
            );
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setConnection(result);
            setActivity(result.activity || []);
            setError(null);
        } catch (error) {
            setError(error.message || "google_temporarily_unavailable");
        }
    }, []);
    useEffect(() => {
        if (!autoFetch) return;
        refresh();
        const onFocus = () => refresh();
        window.addEventListener("focus", onFocus);
        const channel =
            typeof BroadcastChannel !== "undefined"
                ? new BroadcastChannel("mcp-oauth")
                : null;
        if (channel)
            channel.onmessage = (event) => {
                if (event.data?.type === "google-drive-oauth-complete")
                    refresh();
            };
        return () => {
            window.removeEventListener("focus", onFocus);
            channel?.close();
        };
    }, [autoFetch, refresh]);
    useEffect(() => {
        if (!expanded || !connection?.connected) return;
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const response = await fetch(
                    googleDriveAppPath(
                        `/api/colleagues?limit=20&query=${encodeURIComponent(query)}`,
                    ),
                );
                const result = await response.json();
                if (response.ok && active)
                    setAssistants(result.colleagues || []);
            } catch {
                if (active) setAssistants([]);
            }
        }, 250);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [expanded, connection?.connected, query]);

    async function update(body, method = "PATCH") {
        setBusy(true);
        setError(null);
        try {
            const response = await fetch(
                googleDriveAppPath("/api/connectors/google"),
                {
                    method,
                    headers: { "Content-Type": "application/json" },
                    ...(body ? { body: JSON.stringify(body) } : {}),
                },
            );
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            await refresh();
            if (result.revoked === false) setError("google_revocation_pending");
        } catch (error) {
            setError(error.message || "google_temporarily_unavailable");
        } finally {
            setBusy(false);
        }
    }
    const accessOptions = ["none", "read", "edit", "share"].map((access) => (
        <option key={access} value={access}>
            {t(`google_access_${access}`)}
        </option>
    ));
    const connect = (mode) =>
        popup(
            `/code/google-drive?start=${mode === "search" && !connection?.searchEnabled ? "selected" : mode}`,
        );
    const ready =
        connection?.enabled &&
        connection?.connected &&
        !connection.needsReconnect;

    return (
        <ConnectorCard
            title={t("google_drive_title")}
            description={t("google_drive_description")}
            icon={FileText}
            status={
                !connection
                    ? "loading"
                    : !connection.enabled
                      ? connection.status || "setup"
                      : connection.needsReconnect
                        ? "expired"
                        : ready
                          ? "connected"
                          : "disconnected"
            }
            actions={
                !ready && (
                    <button
                        disabled={busy || !connection?.enabled}
                        onClick={() => connect(connection?.mode || "selected")}
                        className={control}
                    >
                        <ExternalLink className="me-2 inline h-4 w-4" />
                        {t(
                            connection?.needsReconnect
                                ? "Reconnect"
                                : "Connect",
                        )}
                    </button>
                )
            }
        >
            {connection?.account && (
                <p className="break-all text-sm text-gray-600 dark:text-gray-300">
                    {connection.account.email}
                </p>
            )}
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
            {connection && !connection.enabled && (
                <p className="text-sm text-gray-600 dark:text-gray-300">
                    {t(
                        connection.status === "disabled"
                            ? "connector_disabled_help"
                            : "connector_setup_help",
                    )}
                </p>
            )}
            {!connection && !error && (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t("Loading...")}
                </p>
            )}
            {connection?.connected && !ready && (
                <button
                    disabled={busy}
                    onClick={() => update(null, "DELETE")}
                    className={control}
                >
                    {t("google_disconnect")}
                </button>
            )}
            {ready && (
                <>
                    <div className="flex flex-wrap gap-2">
                        <button
                            disabled={busy || !connection.pickerEnabled}
                            onClick={() => popup("/code/google-drive?pick=1")}
                            className={control}
                        >
                            {t("google_choose_documents")}
                        </button>
                        <button
                            aria-expanded={expanded}
                            onClick={() => setExpanded(!expanded)}
                            className={control}
                        >
                            <Settings2 className="me-2 inline h-4 w-4" />
                            {t("google_access_and_activity")}
                            <ChevronDown className="ms-2 inline h-4 w-4" />
                        </button>
                        <button
                            onClick={refresh}
                            aria-label={t("Refresh")}
                            className={control}
                        >
                            <RefreshCw className="h-4 w-4" />
                        </button>
                    </div>
                    {!connection.pickerEnabled && (
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                            {t("google_picker_not_configured")}
                        </p>
                    )}
                    <p className="text-xs leading-5 text-gray-600 dark:text-gray-300">
                        {t(
                            connection.mode === "search"
                                ? "google_search_mode_help"
                                : "google_selection_help",
                        )}
                    </p>
                    <ul className="max-h-60 space-y-1 overflow-y-auto">
                        {(connection.selectedFiles || []).map((file) => (
                            <li
                                key={file.id}
                                className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-gray-50 ps-3 dark:bg-gray-900"
                            >
                                <a
                                    href={
                                        file.mimeType ===
                                        "application/vnd.google-apps.document"
                                            ? `https://docs.google.com/document/d/${file.id}/edit`
                                            : `https://drive.google.com/open?id=${file.id}`
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="min-w-0 break-words py-2 text-sm text-blue-700 underline dark:text-blue-300"
                                >
                                    {file.name}
                                </a>
                                <button
                                    disabled={busy}
                                    aria-label={t("Remove {{name}}", {
                                        name: file.name,
                                    })}
                                    onClick={() =>
                                        update({
                                            action: "remove",
                                            fileId: file.id,
                                        })
                                    }
                                    className="min-h-10 min-w-10 shrink-0 rounded-lg text-gray-500 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-gray-700"
                                >
                                    <Trash2 className="mx-auto h-4 w-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                    {!connection.selectedFiles?.length && (
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                            {t("google_no_selected_files")}
                        </p>
                    )}
                    {expanded && (
                        <div className="space-y-4 border-t border-gray-200 pt-4 dark:border-gray-600">
                            <label className="block space-y-2 text-sm">
                                <span>{t("google_default_access")}</span>
                                <select
                                    disabled={busy}
                                    value={connection.defaultAccess}
                                    onChange={(event) =>
                                        update({
                                            action: "access",
                                            access: event.target.value,
                                        })
                                    }
                                    className={`${control} w-full`}
                                >
                                    {accessOptions}
                                </select>
                            </label>
                            <p className="text-xs leading-5 text-gray-600 dark:text-gray-300">
                                {t("google_access_help")}
                            </p>
                            <label className="block space-y-2 text-sm">
                                <span>{t("google_assistant_access")}</span>
                                <input
                                    value={query}
                                    onChange={(event) =>
                                        setQuery(event.target.value)
                                    }
                                    placeholder={t("google_find_assistant")}
                                    className={`${control} w-full`}
                                />
                            </label>
                            {assistants.map((assistant) => (
                                <label
                                    key={assistant.id}
                                    className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <span className="min-w-0 break-words">
                                        {assistant.name}
                                    </span>
                                    <select
                                        disabled={busy}
                                        aria-label={t("google_access_for", {
                                            name: assistant.name,
                                        })}
                                        value={
                                            connection.assistants?.[
                                                assistant.id
                                            ] || "default"
                                        }
                                        onChange={(event) =>
                                            update({
                                                action: "access",
                                                entityId: assistant.id,
                                                access: event.target.value,
                                            })
                                        }
                                        className={`${control} w-full sm:w-auto`}
                                    >
                                        <option value="default">
                                            {t("google_use_default")}
                                        </option>
                                        {accessOptions}
                                    </select>
                                </label>
                            ))}
                            {(connection.searchEnabled ||
                                connection.mode === "search") && (
                                <button
                                    disabled={busy}
                                    onClick={() =>
                                        connect(
                                            connection.mode === "search"
                                                ? "selected"
                                                : "search",
                                        )
                                    }
                                    className={control}
                                >
                                    {t(
                                        connection.mode === "search"
                                            ? "google_use_selected_mode"
                                            : "google_enable_drive_search",
                                    )}
                                </button>
                            )}
                            <div>
                                <h5 className="mb-2 text-sm font-medium">
                                    {t("google_recent_activity")}
                                </h5>
                                {!activity.length && (
                                    <p className="text-xs text-gray-600 dark:text-gray-300">
                                        {t("google_no_activity")}
                                    </p>
                                )}
                                <ul className="space-y-2">
                                    {activity.map((entry, index) => (
                                        <li
                                            key={`${entry.createdAt}-${index}`}
                                            className="text-xs leading-5"
                                        >
                                            <span>
                                                {t(
                                                    `google_operation_${entry.operation}`,
                                                )}{" "}
                                                ·{" "}
                                                {t(
                                                    `google_status_${entry.status}`,
                                                )}
                                            </span>
                                            {entry.details?.file && (
                                                <a
                                                    href={
                                                        entry.details.file.url
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="ms-2 break-words text-blue-700 underline dark:text-blue-300"
                                                >
                                                    {entry.details.file.name}
                                                </a>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <button
                                disabled={busy}
                                onClick={() => update(null, "DELETE")}
                                className={`${control} text-red-700 dark:text-red-300`}
                            >
                                {t("google_disconnect")}
                            </button>
                        </div>
                    )}
                </>
            )}
        </ConnectorCard>
    );
}
