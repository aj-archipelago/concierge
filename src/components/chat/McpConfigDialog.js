"use client";

import Link from "next/link";
import ConnectorCard from "./ConnectorCard";
import useConnectorCatalog from "../../hooks/useConnectorCatalog";
import React, { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MCP_PRESETS, FEATURED_PRESET_IDS } from "../../utils/mcpPresets";
import { Plug, ExternalLink, Plus } from "lucide-react";
import classNames from "../../../app/utils/class-names";
import { useMcpServers } from "../../hooks/useMcpServers";
import { getConnectorIcon } from "../icons/ConnectorIcons";
import { LanguageContext } from "../../contexts/LanguageProvider";
import OverflowScrollArea from "../OverflowScrollArea";
import LocalComputers from "./LocalComputers";
import GoogleDriveConnection from "./GoogleDriveConnection";
import { usesCompanion } from "../../utils/mcpConnectionRoute";

export function McpConfigContent({ autoFetch = true } = {}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const {
        catalog,
        error: catalogError,
        refresh: refreshCatalog,
    } = useConnectorCatalog({ autoFetch });
    const provider = (id) =>
        catalog?.providers?.find((entry) => entry.id === id);
    const [tokenInput, setTokenInput] = useState({});
    const [showTokenInput, setShowTokenInput] = useState({});
    const [showCustomForm, setShowCustomForm] = useState(false);
    const [companionIntent, setCompanionIntent] = useState(null);
    const [throughComputer, setThroughComputer] = useState(false);
    const [customForm, setCustomForm] = useState({
        name: "",
        url: "",
        token: "",
    });

    const {
        mcpServers,
        loading,
        error,
        getConnectionStatus,
        handleConnectPreset: connectPreset,
        handleConnectCustomServer,
        handleSaveToken: saveToken,
        handleAddCustomServer,
        handleRemoveServer,
    } = useMcpServers({ autoFetch });

    const handleConnectPreset = async (presetId) => {
        const result = await connectPreset(presetId);
        if (result?.action === "show-token-input") {
            setShowTokenInput((prev) => ({ ...prev, [presetId]: true }));
        }
    };

    const handleSaveToken = async (presetId) => {
        const token = tokenInput[presetId]?.trim();
        if (!token) return;
        await saveToken(presetId, token);
        setShowTokenInput((prev) => ({ ...prev, [presetId]: false }));
        setTokenInput((prev) => ({ ...prev, [presetId]: "" }));
    };

    const handleAddCustom = async (connectWithOAuth = false) => {
        if (throughComputer || usesCompanion(customForm.url)) {
            setCompanionIntent({ kind: "server", ...customForm });
            setCustomForm({ name: "", url: "", token: "" });
            setShowCustomForm(false);
            setThroughComputer(false);
            return;
        }
        const result = await handleAddCustomServer({
            ...customForm,
            connectWithOAuth,
        });
        if (result?.serverId) {
            setCustomForm({ name: "", url: "", token: "" });
            setShowCustomForm(false);
        }
    };

    const configuredServerIds = Object.keys(mcpServers).filter(
        (id) => !FEATURED_PRESET_IDS.includes(id) && id !== "atlassian_api",
    );
    const canSubmitCustomServer = Boolean(
        customForm.name.trim() && customForm.url.trim(),
    );

    return (
        <div
            dir={direction}
            className="space-y-4 text-gray-900 dark:text-gray-100 [&_button]:min-h-10 [&_input]:min-h-10"
        >
            <div className="space-y-3">
                <p className="text-sm leading-6 text-gray-600 dark:text-gray-300">
                    {t("connector_user_intro")}
                </p>
                <div className="flex flex-wrap gap-3 text-sm">
                    <Link
                        className="inline-flex min-h-10 items-center text-blue-700 underline dark:text-blue-300"
                        href="/help/guides/using-connectors"
                    >
                        {t("connector_help_link")}
                    </Link>
                    {catalog?.canAdminister && (
                        <Link
                            className="inline-flex min-h-10 items-center text-blue-700 underline dark:text-blue-300"
                            href="/admin/connectors"
                        >
                            {t("connector_admin_title")}
                        </Link>
                    )}
                </div>
                {catalogError && (
                    <div
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-300"
                    >
                        {t("connector_settings_unavailable")}{" "}
                        <Button variant="outline" onClick={refreshCatalog}>
                            {t("Retry")}
                        </Button>
                    </div>
                )}
            </div>
            <h4 className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                {t("connector_cloud_services")}
            </h4>
            <GoogleDriveConnection autoFetch={autoFetch} />
            {error && (
                <div className="rounded-md bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-700 dark:text-red-400">
                    {t(error, {
                        defaultValue: t("connector_connection_failed"),
                    })}
                </div>
            )}

            {loading ? (
                <div className="py-8 text-center text-gray-500 dark:text-gray-400">
                    {t("Loading...")}
                </div>
            ) : (
                <div
                    className="space-y-4 [&_button]:min-h-10 [&_input]:min-h-10"
                    dir={direction}
                >
                    <div>
                        <div className="space-y-2">
                            {FEATURED_PRESET_IDS.map((presetId) => {
                                const preset = MCP_PRESETS[presetId];
                                if (!preset) return null;
                                const serverConfig = mcpServers[presetId];
                                const status =
                                    getConnectionStatus(serverConfig);
                                const isConnected = status === "connected";
                                const isTokenMode = showTokenInput[presetId];
                                const PresetIcon = getConnectorIcon(
                                    preset.icon,
                                );
                                return (
                                    <ConnectorCard
                                        key={presetId}
                                        title={t(preset.name)}
                                        description={t(preset.descriptionKey)}
                                        icon={PresetIcon}
                                        status={
                                            !provider(presetId)
                                                ? "loading"
                                                : !provider(presetId).available
                                                  ? provider(presetId).status
                                                  : status
                                        }
                                        actions={
                                            <>
                                                <Button
                                                    size="default"
                                                    variant={
                                                        isConnected
                                                            ? "outline"
                                                            : "default"
                                                    }
                                                    disabled={
                                                        !provider(presetId)
                                                            ?.available ||
                                                        loading
                                                    }
                                                    onClick={() =>
                                                        handleConnectPreset(
                                                            presetId,
                                                        )
                                                    }
                                                >
                                                    <ExternalLink className="me-1 h-4 w-4" />
                                                    {t(
                                                        isConnected ||
                                                            status === "expired"
                                                            ? "Reconnect"
                                                            : "Connect",
                                                    )}
                                                </Button>
                                                {serverConfig && (
                                                    <Button
                                                        variant="outline"
                                                        disabled={loading}
                                                        onClick={() =>
                                                            handleRemoveServer(
                                                                presetId,
                                                            )
                                                        }
                                                    >
                                                        {t("Disconnect")}
                                                    </Button>
                                                )}
                                            </>
                                        }
                                    >
                                        {provider(presetId) &&
                                            !provider(presetId).available && (
                                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                                    {t(
                                                        provider(presetId)
                                                            .status ===
                                                            "disabled"
                                                            ? "connector_disabled_help"
                                                            : "connector_setup_help",
                                                    )}
                                                </p>
                                            )}
                                        {isConnected &&
                                            provider(presetId)?.available && (
                                                <p className="text-xs text-gray-600 dark:text-gray-300">
                                                    {t(
                                                        "connector_assistant_help",
                                                    )}
                                                </p>
                                            )}
                                        {isTokenMode && (
                                            <div className="mt-3 space-y-2">
                                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                                    {preset.tokenHelpText}{" "}
                                                    {preset.tokenHelpUrl && (
                                                        <a
                                                            href={
                                                                preset.tokenHelpUrl
                                                            }
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-blue-500 hover:underline"
                                                        >
                                                            {t("Get token")}
                                                        </a>
                                                    )}
                                                </p>
                                                <div className="flex gap-2">
                                                    <input
                                                        type="password"
                                                        placeholder={
                                                            preset.tokenPlaceholder ||
                                                            t("Paste token...")
                                                        }
                                                        value={
                                                            tokenInput[
                                                                presetId
                                                            ] || ""
                                                        }
                                                        onChange={(e) =>
                                                            setTokenInput(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    [presetId]:
                                                                        e.target
                                                                            .value,
                                                                }),
                                                            )
                                                        }
                                                        className="flex-1 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                    />
                                                    <Button
                                                        size="default"
                                                        onClick={() =>
                                                            handleSaveToken(
                                                                presetId,
                                                            )
                                                        }
                                                        disabled={
                                                            !tokenInput[
                                                                presetId
                                                            ]?.trim()
                                                        }
                                                    >
                                                        {t("Save")}
                                                    </Button>
                                                    <Button
                                                        size="default"
                                                        variant="ghost"
                                                        onClick={() =>
                                                            setShowTokenInput(
                                                                (prev) => ({
                                                                    ...prev,
                                                                    [presetId]: false,
                                                                }),
                                                            )
                                                        }
                                                    >
                                                        {t("Cancel")}
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </ConnectorCard>
                                );
                            })}
                        </div>
                    </div>

                    <LocalComputers
                        intent={companionIntent}
                        onIntentHandled={() => setCompanionIntent(null)}
                    />

                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {t("Custom servers")}
                            </h4>
                            {!showCustomForm && (
                                <Button
                                    size="default"
                                    variant="outline"
                                    disabled={!provider("custom")?.available}
                                    onClick={() => setShowCustomForm(true)}
                                >
                                    <Plus className="me-1 h-4 w-4" />
                                    {t("Add server")}
                                </Button>
                            )}
                        </div>
                        <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
                            {t(
                                provider("custom")?.status === "disabled"
                                    ? "connector_disabled_help"
                                    : "connector_custom_description",
                            )}
                        </p>
                        {showCustomForm && (
                            <div
                                className={classNames(
                                    "rounded-xl border p-4 space-y-2",
                                    "border-gray-200 dark:border-gray-600",
                                    "bg-white dark:bg-gray-800",
                                )}
                            >
                                <input
                                    type="text"
                                    placeholder={t("Name (e.g. My Server)")}
                                    value={customForm.name}
                                    onChange={(e) =>
                                        setCustomForm((prev) => ({
                                            ...prev,
                                            name: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <input
                                    type="url"
                                    placeholder={t("mcp_url_placeholder")}
                                    value={customForm.url}
                                    onChange={(e) =>
                                        setCustomForm((prev) => ({
                                            ...prev,
                                            url: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <input
                                    type="password"
                                    placeholder={t("Bearer token (optional)")}
                                    value={customForm.token}
                                    onChange={(e) =>
                                        setCustomForm((prev) => ({
                                            ...prev,
                                            token: e.target.value,
                                        }))
                                    }
                                    className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                {usesCompanion(customForm.url) ? (
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {t(
                                            "This address connects through Companion automatically.",
                                        )}
                                    </p>
                                ) : (
                                    <label className="flex min-h-10 items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                        <input
                                            type="checkbox"
                                            checked={throughComputer}
                                            onChange={(event) =>
                                                setThroughComputer(
                                                    event.target.checked,
                                                )
                                            }
                                        />
                                        {t(
                                            "Use this computer’s connection (VPN or private network)",
                                        )}
                                    </label>
                                )}
                                {!usesCompanion(customForm.url) &&
                                    !throughComputer && (
                                        <p className="text-xs text-gray-500 dark:text-gray-400">
                                            {t("mcp_custom_oauth_hint")}
                                        </p>
                                    )}
                                <div className="flex flex-wrap justify-end gap-2">
                                    <Button
                                        size="default"
                                        variant="ghost"
                                        onClick={() => {
                                            setShowCustomForm(false);
                                            setCustomForm({
                                                name: "",
                                                url: "",
                                                token: "",
                                            });
                                        }}
                                    >
                                        {t("Cancel")}
                                    </Button>
                                    {!usesCompanion(customForm.url) &&
                                        !throughComputer && (
                                            <Button
                                                size="default"
                                                variant="outline"
                                                onClick={() =>
                                                    handleAddCustom(true)
                                                }
                                                disabled={
                                                    !canSubmitCustomServer
                                                }
                                            >
                                                <ExternalLink className="me-1 h-4 w-4" />
                                                {t("Add & connect OAuth")}
                                            </Button>
                                        )}
                                    <Button
                                        size="default"
                                        onClick={() => handleAddCustom(false)}
                                        disabled={
                                            !canSubmitCustomServer ||
                                            loading ||
                                            !provider(
                                                throughComputer ||
                                                    usesCompanion(
                                                        customForm.url,
                                                    )
                                                    ? "companion"
                                                    : "custom",
                                            )?.available
                                        }
                                    >
                                        {t(
                                            usesCompanion(customForm.url) ||
                                                throughComputer
                                                ? "Continue in Companion"
                                                : "Add",
                                        )}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>

                    <div>
                        <h4 className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">
                            {t("connector_custom_connections")}
                        </h4>
                        {configuredServerIds.length === 0 ? (
                            <p className="text-xs leading-5 text-gray-500 dark:text-gray-400">
                                {t("connector_no_custom_servers")}
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {configuredServerIds.map((serverId) => {
                                    const config = mcpServers[serverId];
                                    const preset = MCP_PRESETS[serverId];
                                    const displayName =
                                        preset?.name ||
                                        config?.name ||
                                        serverId.replace(/^custom-/, "");
                                    const status = getConnectionStatus(config);
                                    return (
                                        <li key={serverId}>
                                            <ConnectorCard
                                                title={displayName}
                                                icon={Plug}
                                                status={
                                                    provider("custom")
                                                        ?.status === "disabled"
                                                        ? "disabled"
                                                        : status ===
                                                            "disconnected"
                                                          ? "configured"
                                                          : status
                                                }
                                                actions={
                                                    <>
                                                        <Button
                                                            variant="outline"
                                                            disabled={
                                                                !provider(
                                                                    "custom",
                                                                )?.available ||
                                                                config?.disabled ||
                                                                loading
                                                            }
                                                            onClick={() =>
                                                                handleConnectCustomServer(
                                                                    serverId,
                                                                )
                                                            }
                                                        >
                                                            <ExternalLink className="me-1 h-4 w-4" />
                                                            {t(
                                                                status ===
                                                                    "connected"
                                                                    ? "Reconnect"
                                                                    : "Connect OAuth",
                                                            )}
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            disabled={loading}
                                                            onClick={() =>
                                                                handleRemoveServer(
                                                                    serverId,
                                                                )
                                                            }
                                                        >
                                                            {t("Disconnect")}
                                                        </Button>
                                                    </>
                                                }
                                            >
                                                <p
                                                    dir="ltr"
                                                    className="break-all text-xs text-gray-600 dark:text-gray-300"
                                                >
                                                    {config?.url}
                                                </p>
                                                <p className="text-xs leading-5 text-gray-600 dark:text-gray-300">
                                                    {t(
                                                        status === "disabled" ||
                                                            provider("custom")
                                                                ?.status ===
                                                                "disabled"
                                                            ? "connector_disabled_help"
                                                            : status ===
                                                                "disconnected"
                                                              ? "connector_public_server_help"
                                                              : "connector_assistant_help",
                                                    )}
                                                </p>
                                            </ConnectorCard>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default function McpConfigDialog({ open, onOpenChange }) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                dir={direction}
                className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-lg p-0 text-gray-900 dark:text-gray-100 sm:max-w-xl [&>button]:top-2 [&>button]:end-2 [&>button]:flex [&>button]:h-10 [&>button]:w-10 [&>button]:items-center [&>button]:justify-center"
            >
                <DialogHeader className="shrink-0 border-b border-gray-200 py-4 ps-5 pe-12 text-start dark:border-gray-700">
                    <DialogTitle className="flex items-center gap-2">
                        <Plug className="h-5 w-5" />
                        {t("Connectors")}
                    </DialogTitle>
                    <DialogDescription>
                        {t("mcp_dialog_description")}
                    </DialogDescription>
                </DialogHeader>
                <OverflowScrollArea
                    label={t("Connectors")}
                    className="flex-1"
                    viewportClassName="p-4 sm:p-5"
                >
                    {open && <McpConfigContent />}
                </OverflowScrollArea>
            </DialogContent>
        </Dialog>
    );
}
