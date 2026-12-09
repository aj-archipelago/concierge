"use client";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { useTour } from "../../contexts/TourContext";
import { ASSISTANTS_TOUR_ID } from "../../tours/assistantsTour";

export default function AssistantsWelcome({ onStart }) {
    const { t } = useTranslation();
    const { isTourCompleted, completeTour } = useTour();
    if (isTourCompleted(ASSISTANTS_TOUR_ID)) return null;
    return (
        <section
            aria-label={t("assistantsTour.welcomeTitle")}
            className="flex items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
        >
            <div className="min-w-0 flex-1">
                <h2 className="font-semibold">
                    {t("assistantsTour.welcomeTitle")}
                </h2>
                <p className="mt-1">{t("assistantsTour.welcomeBody")}</p>
                <div className="mt-2 flex flex-wrap gap-x-4">
                    <button
                        type="button"
                        className="min-h-10 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-sky-500"
                        onClick={onStart}
                    >
                        {t("Take a tour")}
                    </button>
                    <Link
                        className="inline-flex min-h-10 items-center underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-sky-500"
                        href="/help/guides/using-colleagues"
                    >
                        {t("assistantsTour.guide")}
                    </Link>
                </div>
            </div>
            <button
                type="button"
                aria-label={t("Dismiss")}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-sky-100 focus-visible:ring-2 focus-visible:ring-sky-500 dark:hover:bg-sky-900"
                onClick={() => completeTour(ASSISTANTS_TOUR_ID)}
            >
                <X className="h-4 w-4" />
            </button>
        </section>
    );
}
