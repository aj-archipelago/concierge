"use client";
import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssistantDirectory } from "../../hooks/useColleagues";
import { LanguageContext } from "../../contexts/LanguageProvider";
import AssistantBrowseGroups, {
    AssistantPageRows,
    useAssistantRecents,
} from "./AssistantBrowseGroups";

export default function AssistantPicker({ onSelect, accountId }) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const { recentIds, remember } = useAssistantRecents(accountId);
    const select = (assistant) => {
        remember(assistant.id);
        onSelect(assistant);
    };
    const [text, setText] = useState("");
    const [query, setQuery] = useState("");
    const [offset, setOffset] = useState(0);
    useEffect(() => {
        const timer = setTimeout(() => {
            setQuery(text.trim());
            setOffset(0);
        }, 200);
        return () => clearTimeout(timer);
    }, [text]);
    const result = useAssistantDirectory({
        query,
        offset,
        limit: 20,
        ...(!query && { group: "featured", recentIds }),
        status: "active",
    });
    return (
        <div dir={direction} className="min-w-0 space-y-1 p-1">
            <input
                type="search"
                aria-label={t("assistantDirectory.search")}
                placeholder={t("assistantDirectory.search")}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="sticky top-0 min-h-10 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
            />
            <AssistantPageRows
                {...{ result, offset, setOffset }}
                onSelect={select}
                menu
            />
            {!text.trim() && (
                <AssistantBrowseGroups
                    counts={result.data?.groups}
                    options={{ status: "active", recentIds }}
                    onSelect={select}
                    menu
                />
            )}
        </div>
    );
}
