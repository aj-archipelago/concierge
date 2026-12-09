"use client";

import { useTranslation } from "react-i18next";

export function ConnectorStatus({ status }) {
    const { t } = useTranslation();
    const color = ["connected", "ready", "online"].includes(status)
        ? "bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300"
        : ["expired", "setup", "error"].includes(status)
          ? "bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200"
          : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300";
    return (
        <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${color}`}
        >
            {t(`connector_status_${status}`)}
        </span>
    );
}

export default function ConnectorCard({
    title,
    dir,
    description,
    icon: Icon,
    status,
    actions,
    children,
}) {
    return (
        <section
            dir={dir}
            aria-label={title}
            className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                    {Icon && (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-900">
                            <Icon className="h-5 w-5" />
                        </div>
                    )}
                    <div className="min-w-0 space-y-1">
                        <h3 className="break-words text-sm font-semibold">
                            {title}
                        </h3>
                        {description && (
                            <p className="text-sm leading-6 text-gray-600 dark:text-gray-300">
                                {description}
                            </p>
                        )}
                        {status && <ConnectorStatus status={status} />}
                    </div>
                </div>
                {actions && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                        {actions}
                    </div>
                )}
            </div>
            {children}
        </section>
    );
}
