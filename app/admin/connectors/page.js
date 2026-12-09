"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { ChevronDown, Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "../../../src/layout/PageHeader";
import { LanguageContext } from "../../../src/contexts/LanguageProvider";
import { CONNECTOR_PROVIDERS } from "../../../src/utils/connectorProviders";
import { googleDriveAppPath } from "../../../src/utils/googleDrivePaths";
import { ConnectorStatus } from "../../../src/components/chat/ConnectorCard";
import useConnectorCatalog from "../../../src/hooks/useConnectorCatalog";

const control =
    "min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 disabled:opacity-50";
const muted = "text-sm leading-6 text-gray-600 dark:text-gray-300";

function Registration({ entry, onChange, onRemove }) {
    const { t } = useTranslation();
    return (
        <fieldset className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-600">
            <legend className="max-w-full break-all px-1 text-sm font-medium">
                {entry.url || t("connector_new_registration")}
            </legend>
            {[
                "url",
                "clientId",
                "issuer",
                "authorizationEndpoint",
                "tokenEndpoint",
            ].map((key) => (
                <label key={key} className="block space-y-1 text-sm">
                    <span>{t(`connector_registration_${key}`)}</span>
                    <input
                        dir="ltr"
                        type={key === "clientId" ? "text" : "url"}
                        required
                        value={entry[key] || ""}
                        onChange={(event) =>
                            onChange({ ...entry, [key]: event.target.value })
                        }
                        className={control}
                    />
                </label>
            ))}
            <label className="block space-y-1 text-sm">
                <span>{t("connector_client_secret")}</span>
                <input
                    type="password"
                    autoComplete="new-password"
                    value={entry.clientSecret || ""}
                    placeholder={t(
                        entry.hasSecret
                            ? "connector_keep_secret"
                            : "connector_optional_secret",
                    )}
                    onChange={(event) =>
                        onChange({ ...entry, clientSecret: event.target.value })
                    }
                    className={control}
                />
            </label>
            {entry.hasSecret && (
                <label className="flex min-h-10 items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        checked={entry.clientSecret === null}
                        onChange={(event) =>
                            onChange({
                                ...entry,
                                clientSecret: event.target.checked ? null : "",
                            })
                        }
                    />
                    {t("connector_clear_secret")}
                </label>
            )}
            <label className="block space-y-1 text-sm">
                <span>{t("connector_scopes")}</span>
                <input
                    dir="ltr"
                    value={entry.scopesText ?? entry.scopes.join(" ")}
                    onChange={(event) =>
                        onChange({ ...entry, scopesText: event.target.value })
                    }
                    className={control}
                />
            </label>
            <Button type="button" variant="outline" onClick={onRemove}>
                <Trash2 className="me-2 h-4 w-4" />
                {t("connector_remove_registration")}
            </Button>
        </fieldset>
    );
}

function ProviderSettings({
    definition,
    applicationUrl,
    saved,
    revision,
    canSave,
    onSaved,
    onReload,
}) {
    const { t } = useTranslation();
    const [baseRevision, setBaseRevision] = useState(revision);
    const [enabled, setEnabled] = useState(saved.enabled);
    const [values, setValues] = useState({});
    const [inherit, setInherit] = useState([]);
    const [registrations, setRegistrations] = useState(
        saved.registrations || [],
    );
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);
    const [callback, setCallback] = useState("");
    useEffect(() => {
        if (!dirty) {
            setBaseRevision(revision);
            setEnabled(saved.enabled);
            setRegistrations(saved.registrations || []);
        }
    }, [dirty, revision, saved]);
    useEffect(() => {
        if (definition.callback)
            setCallback(
                `${applicationUrl ? new URL(applicationUrl).origin : window.location.origin}${googleDriveAppPath(definition.callback)}`,
            );
    }, [definition.callback, applicationUrl]);
    const change = (key, value) => {
        setValues((current) => ({ ...current, [key]: value }));
        setInherit((current) => current.filter((field) => field !== key));
        setDirty(true);
        setSuccess(false);
    };
    async function save(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        setSuccess(false);
        try {
            const response = await fetch(
                googleDriveAppPath("/api/admin/connectors"),
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        provider: definition.id,
                        revision: baseRevision,
                        enabled,
                        values,
                        inherit,
                        ...(definition.id === "custom"
                            ? {
                                  registrations: registrations.map(
                                      ({ scopesText, ...entry }) => ({
                                          ...entry,
                                          scopes:
                                              scopesText === undefined
                                                  ? entry.scopes
                                                  : scopesText
                                                        .trim()
                                                        .split(/\s+/)
                                                        .filter(Boolean),
                                      }),
                                  ),
                              }
                            : {}),
                    }),
                },
            );
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setValues({});
            setInherit([]);
            setDirty(false);
            setSuccess(true);
            setRegistrations(
                result.providers.find((p) => p.id === definition.id)
                    .registrations || [],
            );
            onSaved(result);
        } catch (error) {
            setError(error.message || "connector_settings_unavailable");
        } finally {
            setBusy(false);
        }
    }
    return (
        <form
            onSubmit={save}
            className="space-y-5 border-t border-gray-200 p-4 dark:border-gray-600"
        >
            <p className={muted}>{t(definition.setup)}</p>
            {definition.setupUrl && (
                <a
                    href={definition.setupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center text-sm text-blue-700 underline dark:text-blue-300"
                >
                    {t("connector_provider_console")}
                    <ExternalLink className="ms-2 h-4 w-4" />
                </a>
            )}
            {callback && (
                <label className="block space-y-2 text-sm">
                    <span className="font-medium">
                        {t("connector_callback_url")}
                    </span>
                    <div className="flex gap-2">
                        <input
                            readOnly
                            dir="ltr"
                            value={callback}
                            className={control}
                            onFocus={(event) => event.target.select()}
                        />
                        <Button
                            type="button"
                            variant="outline"
                            aria-label={t("connector_copy_callback")}
                            onClick={() =>
                                navigator.clipboard
                                    .writeText(callback)
                                    .catch(() =>
                                        setError("connector_copy_failed"),
                                    )
                            }
                        >
                            <Copy className="h-4 w-4" />
                        </Button>
                    </div>
                </label>
            )}
            <label className="flex min-h-10 items-center gap-3 text-sm font-medium">
                <input
                    type="checkbox"
                    role="switch"
                    checked={enabled}
                    disabled={busy}
                    onChange={(event) => {
                        setEnabled(event.target.checked);
                        setDirty(true);
                        setSuccess(false);
                    }}
                />
                {t("connector_enable_provider")}
            </label>
            <p className={muted}>{t("connector_disable_help")}</p>
            {!!saved.missing.length && (
                <p className="text-sm text-amber-800 dark:text-amber-200">
                    {t("connector_missing_fields", {
                        fields: saved.missing
                            .map((key) =>
                                t(
                                    definition.fields.find((f) => f.key === key)
                                        .label,
                                ),
                            )
                            .join(", "),
                    })}
                </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
                {definition.fields.map((field) => (
                    <div
                        key={field.key}
                        className={
                            field.type === "boolean"
                                ? "sm:col-span-2"
                                : "min-w-0 space-y-1"
                        }
                    >
                        <label
                            className={
                                field.type === "boolean"
                                    ? "flex min-h-10 items-center gap-3 text-sm"
                                    : "block space-y-2 text-sm"
                            }
                        >
                            <span>
                                {t(field.label)}
                                {field.required ? " *" : ""}
                            </span>
                            {field.type === "boolean" ? (
                                <input
                                    type="checkbox"
                                    checked={
                                        values[field.key] ??
                                        saved.values[field.key] ??
                                        false
                                    }
                                    disabled={busy}
                                    onChange={(event) =>
                                        change(field.key, event.target.checked)
                                    }
                                />
                            ) : (
                                <input
                                    type={
                                        field.secret
                                            ? "password"
                                            : field.type === "url"
                                              ? "url"
                                              : "text"
                                    }
                                    dir="ltr"
                                    autoComplete={
                                        field.secret ? "new-password" : "off"
                                    }
                                    value={
                                        values[field.key] ??
                                        (field.secret
                                            ? ""
                                            : saved.values[field.key] || "")
                                    }
                                    placeholder={
                                        field.secret
                                            ? t(
                                                  saved.secrets[field.key]
                                                      ? "connector_keep_secret"
                                                      : "connector_enter_secret",
                                              )
                                            : undefined
                                    }
                                    disabled={
                                        busy ||
                                        inherit.includes(field.key) ||
                                        values[field.key] === null
                                    }
                                    onChange={(event) =>
                                        change(field.key, event.target.value)
                                    }
                                    className={control}
                                />
                            )}
                        </label>
                        {field.help && (
                            <p className="text-xs leading-5 text-gray-600 dark:text-gray-300">
                                {t(field.help)}
                            </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 text-xs text-gray-500 dark:text-gray-400">
                            <span>
                                {t(
                                    `connector_source_${inherit.includes(field.key) ? "inherit" : saved.sources[field.key]}`,
                                )}
                            </span>
                            {saved.sources[field.key] === "admin" && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    className="min-h-10 underline"
                                    onClick={() => {
                                        setInherit((current) => [
                                            ...new Set([...current, field.key]),
                                        ]);
                                        setDirty(true);
                                    }}
                                >
                                    {t("connector_use_deployment")}
                                </button>
                            )}
                            {field.secret && saved.secrets[field.key] && (
                                <label className="flex min-h-10 items-center gap-1">
                                    <input
                                        type="checkbox"
                                        checked={values[field.key] === null}
                                        disabled={busy}
                                        onChange={(event) =>
                                            change(
                                                field.key,
                                                event.target.checked
                                                    ? null
                                                    : "",
                                            )
                                        }
                                    />
                                    {t("connector_clear_secret")}
                                </label>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {definition.id === "custom" && (
                <div className="space-y-4">
                    {registrations.map((entry, index) => (
                        <Registration
                            key={index}
                            entry={entry}
                            onChange={(next) => {
                                setRegistrations((items) =>
                                    items.map((item, i) =>
                                        i === index ? next : item,
                                    ),
                                );
                                setDirty(true);
                            }}
                            onRemove={() => {
                                setRegistrations((items) =>
                                    items.filter((_, i) => i !== index),
                                );
                                setDirty(true);
                            }}
                        />
                    ))}
                    <Button
                        type="button"
                        variant="outline"
                        disabled={busy || registrations.length >= 50}
                        onClick={() => {
                            setRegistrations((items) => [
                                ...items,
                                { url: "", scopes: [] },
                            ]);
                            setDirty(true);
                        }}
                    >
                        <Plus className="me-2 h-4 w-4" />
                        {t("connector_add_registration")}
                    </Button>
                </div>
            )}
            <div className="space-y-3">
                {error && (
                    <div
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-300"
                    >
                        {t(error, {
                            defaultValue: t("connector_settings_unavailable"),
                        })}
                        {error === "connector_settings_conflict" && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={onReload}
                            >
                                {t("connector_reload_settings")}
                            </Button>
                        )}
                    </div>
                )}
                {success && (
                    <p
                        role="status"
                        className="text-sm text-green-800 dark:text-green-300"
                    >
                        {t("connector_settings_saved")}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <Button disabled={busy || !dirty || !canSave}>
                        {t(busy ? "Saving..." : "Save changes")}
                    </Button>
                    {dirty && (
                        <span className={muted}>{t("connector_unsaved")}</span>
                    )}
                </div>
            </div>
        </form>
    );
}

export default function ConnectorAdministrationPage() {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const { catalog, setCatalog, error, refresh } = useConnectorCatalog({
        admin: true,
    });
    const [expanded, setExpanded] = useState("google");
    const [generation, setGeneration] = useState(0);
    async function reload() {
        await refresh();
        setGeneration((value) => value + 1);
    }
    return (
        <div
            dir={direction}
            className="mx-auto w-full max-w-4xl space-y-5 p-4 text-gray-900 dark:text-gray-100 sm:p-6"
        >
            <PageHeader titleKey="connector_admin_title" />
            <p className={muted}>{t("connector_admin_intro")}</p>
            <div className="flex flex-wrap gap-4 text-sm">
                <Link
                    className="inline-flex min-h-10 items-center text-blue-700 underline dark:text-blue-300"
                    href="/connectors"
                >
                    {t("connector_open_user_page")}
                </Link>
                <Link
                    className="inline-flex min-h-10 items-center text-blue-700 underline dark:text-blue-300"
                    href="/help/guides/using-connectors"
                >
                    {t("connector_help_link")}
                </Link>
            </div>
            {error && (
                <div
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                >
                    {t(error, {
                        defaultValue: t("connector_settings_unavailable"),
                    })}
                    <Button variant="outline" onClick={reload}>
                        {t("Retry")}
                    </Button>
                </div>
            )}
            {!catalog && !error && (
                <p role="status" className={muted}>
                    {t("Loading...")}
                </p>
            )}
            {catalog && !catalog.canSave && (
                <p
                    role="alert"
                    className="text-sm text-amber-800 dark:text-amber-200"
                >
                    {t("connector_encryption_required")}
                </p>
            )}
            {catalog &&
                CONNECTOR_PROVIDERS.map((definition) => {
                    const saved = catalog.providers.find(
                        (p) => p.id === definition.id,
                    );
                    return (
                        <section
                            key={definition.id}
                            aria-label={t(definition.name)}
                            className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800"
                        >
                            <h2>
                                <button
                                    className="flex min-h-16 w-full items-center justify-between gap-3 p-4 text-start"
                                    aria-expanded={expanded === definition.id}
                                    onClick={() =>
                                        setExpanded(
                                            expanded === definition.id
                                                ? null
                                                : definition.id,
                                        )
                                    }
                                >
                                    <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                                        {t(definition.name)}
                                    </span>
                                    <span className="flex items-center gap-3">
                                        <ConnectorStatus
                                            status={saved.status}
                                        />
                                        <ChevronDown className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                                    </span>
                                </button>
                            </h2>
                            <div hidden={expanded !== definition.id}>
                                <ProviderSettings
                                    key={`${definition.id}-${generation}`}
                                    definition={definition}
                                    applicationUrl={catalog.applicationUrl}
                                    saved={saved}
                                    revision={catalog.revision}
                                    canSave={catalog.canSave}
                                    onSaved={setCatalog}
                                    onReload={reload}
                                />
                            </div>
                        </section>
                    );
                })}
        </div>
    );
}
