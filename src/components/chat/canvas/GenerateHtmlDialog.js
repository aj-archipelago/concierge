"use client";

import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Sparkles } from "lucide-react";
import { LanguageContext } from "@/src/contexts/LanguageProvider";
import { selectAppletIdeaRecipes } from "@/src/content/homePageRecipes";

const FALLBACK_SUGGESTIONS = selectAppletIdeaRecipes([], 4).map(
    (recipe) => recipe.prompt,
);

export default function GenerateHtmlDialog({ show, onHide, onGenerate }) {
    const { t } = useTranslation();
    const { language = "en", direction = "ltr" } =
        useContext(LanguageContext) || {};
    const [prompt, setPrompt] = useState("");
    const [suggestions, setSuggestions] = useState([]);
    const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);

    useEffect(() => {
        if (!show) return undefined;
        const ac = new AbortController();
        setIsLoadingSuggestions(true);
        fetch(
            `/api/home-page-suggestions?scope=applet&language=${encodeURIComponent(language || "en")}`,
            { signal: ac.signal },
        )
            .then((res) => (res.ok ? res.json() : { suggestions: [] }))
            .then((data) => {
                if (ac.signal.aborted) return;
                const list = Array.isArray(data?.suggestions)
                    ? data.suggestions
                    : [];
                setSuggestions(list.length ? list : FALLBACK_SUGGESTIONS);
            })
            .catch(() => {
                if (!ac.signal.aborted) {
                    setSuggestions(FALLBACK_SUGGESTIONS);
                }
            })
            .finally(() => {
                if (!ac.signal.aborted) {
                    setIsLoadingSuggestions(false);
                }
            });

        return () => ac.abort();
    }, [show, language]);

    const handleGenerate = () => {
        if (!prompt.trim()) return;
        onGenerate(prompt.trim());
        handleClose();
    };

    const handleClose = () => {
        setPrompt("");
        onHide();
    };

    return (
        <Dialog
            open={show}
            onOpenChange={(open) => {
                if (!open) handleClose();
            }}
        >
            <DialogContent
                dir={direction}
                className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
            >
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-start">
                        <Sparkles className="h-5 w-5 shrink-0 text-sky-500" />
                        {t("Generate Applet")}
                    </DialogTitle>
                    <DialogDescription className="text-start">
                        {t(
                            "Describe anything you can imagine — an interactive studio, a visual world, a personal tool, or an AI workflow — and we'll craft it for you.",
                        )}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="space-y-3">
                        {isLoadingSuggestions ? (
                            <div className="flex items-center gap-2 text-sm text-gray-400 dark:text-gray-500">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                {t("Loading suggestions...")}
                            </div>
                        ) : suggestions.length > 0 ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {suggestions.map((suggestion) => (
                                    <button
                                        key={suggestion}
                                        type="button"
                                        onClick={() => setPrompt(t(suggestion))}
                                        className="flex min-h-10 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-start text-xs text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:border-sky-700 dark:hover:bg-sky-900/40"
                                    >
                                        <Sparkles className="h-3 w-3 shrink-0" />
                                        <span>{t(suggestion)}</span>
                                    </button>
                                ))}
                            </div>
                        ) : null}
                        <div>
                            <label className="mb-1.5 block text-start text-xs font-medium text-gray-600 dark:text-gray-300">
                                {t("Describe the applet you want to create")}
                            </label>
                            <textarea
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                placeholder={t(
                                    "generate_applet_prompt_placeholder",
                                )}
                                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-start text-sm text-gray-900 placeholder-gray-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder-gray-500 dark:focus:border-sky-400"
                                dir="auto"
                                rows={3}
                                onKeyDown={(e) => {
                                    if (
                                        e.key === "Enter" &&
                                        (e.metaKey || e.ctrlKey)
                                    ) {
                                        e.preventDefault();
                                        handleGenerate();
                                    }
                                }}
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={handleClose}
                            className="min-h-10 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                        >
                            {t("Cancel")}
                        </button>
                        <button
                            type="button"
                            onClick={handleGenerate}
                            disabled={!prompt.trim()}
                            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Sparkles className="h-4 w-4 shrink-0" />
                            {t("Generate")}
                        </button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
