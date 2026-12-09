"use client";

import { useContext, useEffect, useState } from "react";
import Link from "next/link";
import {
    Download,
    Monitor,
    FolderOpen,
    ShieldCheck,
    ArrowUpRight,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import PageHeader from "../../src/layout/PageHeader";
import { LanguageContext } from "../../src/contexts/LanguageProvider";
import LocalComputers from "../../src/components/chat/LocalComputers";

export default function CompanionPage() {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const [config, setConfig] = useState(null);
    const [error, setError] = useState(false);
    const [platform, setPlatform] = useState("");
    useEffect(() => {
        let active = true;
        setPlatform(
            /Mac/i.test(navigator.userAgent)
                ? "mac"
                : /Windows/i.test(navigator.userAgent)
                  ? "windows"
                  : "",
        );
        fetch("/api/companion/config", { cache: "no-store" })
            .then(async (response) => {
                if (!response.ok) throw new Error();
                const data = await response.json();
                if (active) setConfig(data);
            })
            .catch(() => {
                if (active) setError(true);
            });
        return () => {
            active = false;
        };
    }, []);
    const platforms =
        platform === "windows" ? ["windows", "mac"] : ["mac", "windows"];
    return (
        <main
            dir={direction}
            className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6"
        >
            <PageHeader titleKey="Concierge Companion" />
            <section className="relative overflow-hidden rounded-3xl border border-violet-100 bg-gradient-to-br from-violet-50 via-white to-sky-50 p-6 dark:border-violet-900 dark:from-violet-950 dark:via-gray-900 dark:to-slate-900 sm:p-6">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm dark:bg-violet-500 dark:text-white">
                    <Monitor aria-hidden="true" className="h-5 w-5" />
                </div>
                <h2 className="max-w-xl text-2xl font-semibold tracking-tight text-gray-950 dark:text-gray-50 sm:text-3xl">
                    {t("companion_headline")}
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-6 text-gray-600 dark:text-gray-300">
                    {t("companion_intro")}
                </p>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3 text-sm text-gray-600 dark:text-gray-300">
                    <span className="flex items-center gap-2">
                        <FolderOpen aria-hidden="true" className="h-4 w-4" />
                        {t("companion_folders")}
                    </span>
                    <span className="flex items-center gap-2">
                        <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                        {t("companion_control")}
                    </span>
                </div>
            </section>
            <section
                className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900 sm:p-6"
                aria-labelledby="companion-download"
            >
                <h2
                    id="companion-download"
                    className="text-lg font-semibold text-gray-900 dark:text-gray-100"
                >
                    {t("companion_step_download")}
                </h2>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                    {t("companion_platforms")}
                </p>
                {config?.internalPreview && (
                    <p
                        role="note"
                        className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    >
                        {t("companion_internal_preview_help")}
                    </p>
                )}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {platforms.map((os) =>
                        config?.downloads?.[os] ? (
                            <Button
                                asChild
                                key={os}
                                variant={
                                    os === platform ? "default" : "outline"
                                }
                                className="min-h-12 justify-center"
                            >
                                <a href={config.downloads[os]}>
                                    <Download
                                        aria-hidden="true"
                                        className="me-2 h-4 w-4"
                                    />
                                    {t(
                                        os === "mac"
                                            ? "Download for Mac"
                                            : "Download for Windows",
                                    )}
                                </a>
                            </Button>
                        ) : (
                            <div
                                key={os}
                                className="rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-600 dark:border-gray-600 dark:text-gray-300"
                            >
                                <span className="font-medium">
                                    {t(
                                        os === "mac"
                                            ? "Download for Mac"
                                            : "Download for Windows",
                                    )}
                                </span>
                                <p className="mt-1 text-xs">
                                    {t(
                                        error
                                            ? "companion_download_error"
                                            : config
                                              ? "companion_download_pending"
                                              : "Loading...",
                                    )}
                                </p>
                            </div>
                        ),
                    )}
                </div>
                <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">
                    {t("companion_install_mac")}
                </p>
                {config?.internalPreview && config.downloads?.mac && (
                    <details
                        open={platform === "mac"}
                        className="mt-2 rounded-lg border border-gray-200 px-3 text-sm text-gray-800 dark:border-gray-700 dark:text-gray-200"
                    >
                        <summary className="min-h-10 cursor-pointer py-2.5 font-medium">
                            {t("companion_mac_preview_first_open")}
                        </summary>
                        <ol className="list-decimal space-y-2 pb-3 ps-5">
                            <li>{t("companion_mac_preview_gatekeeper")}</li>
                            <li>{t("companion_mac_preview_keychain")}</li>
                        </ol>
                    </details>
                )}
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                    {t("companion_install_windows")}
                </p>
            </section>
            <section aria-labelledby="companion-connect" className="space-y-3">
                <h2
                    id="companion-connect"
                    className="text-lg font-semibold text-gray-900 dark:text-gray-100"
                >
                    {t("companion_step_connect")}
                </h2>
                <p className="text-sm leading-6 text-gray-600 dark:text-gray-300">
                    {t("companion_connect_help")}
                </p>
                <LocalComputers showDownloadLink={false} />
            </section>
            <section className="rounded-2xl bg-gray-50 p-5 dark:bg-gray-800 sm:p-6">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                    {t("companion_step_use")}
                </h2>
                <p className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                    {t("companion_use_help")}
                </p>
                <p className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">
                    {t("companion_background_limit")}
                </p>
                <Link
                    href="/help/guides/using-connectors"
                    className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-violet-700 underline underline-offset-4 dark:text-violet-300"
                >
                    {t("connector_help_link")}
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                </Link>
            </section>
        </main>
    );
}
