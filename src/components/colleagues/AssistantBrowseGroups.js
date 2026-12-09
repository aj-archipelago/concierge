"use client";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAssistantDirectory } from "../../hooks/useColleagues";
import ColleagueAvatar from "./ColleagueAvatar";

const RECENT_LIMIT = 12;
const RECENT_AGE = 30 * 24 * 60 * 60 * 1000;
function readRecent(accountId) {
    if (!accountId) return [];
    try {
        const entries = JSON.parse(
            localStorage.getItem("assistant-recent:" + accountId) || "[]",
        );
        return entries
            .filter(
                (entry) =>
                    typeof entry?.id === "string" &&
                    entry.id.length > 0 &&
                    entry.id.length <= 256 &&
                    Number.isFinite(entry.at) &&
                    entry.at <= Date.now() &&
                    entry.at > Date.now() - RECENT_AGE,
            )
            .slice(0, RECENT_LIMIT);
    } catch {
        return [];
    }
}
export function useAssistantRecents(accountId) {
    const [snapshot, setSnapshot] = useState(null);
    useEffect(() => {
        setSnapshot({
            accountId,
            ids: readRecent(accountId).map((entry) => entry.id),
        });
    }, [accountId]);
    const remember = (id) => {
        if (!accountId || typeof id !== "string" || !id || id.length > 256)
            return;
        const entries = [
            { id, at: Date.now() },
            ...readRecent(accountId).filter((entry) => entry.id !== id),
        ].slice(0, RECENT_LIMIT);
        try {
            localStorage.setItem(
                "assistant-recent:" + accountId,
                JSON.stringify(entries),
            );
        } catch {
            /* Browser storage is optional. */
        }
        setSnapshot({ accountId, ids: entries.map((entry) => entry.id) });
    };
    return {
        recentIds:
            snapshot && snapshot.accountId === accountId ? snapshot.ids : [],
        remember,
    };
}
export function AssistantPageRows({
    result,
    offset,
    setOffset,
    onSelect,
    menu = false,
}) {
    const { t } = useTranslation();
    return (
        <>
            {result.data?.colleagues.map((assistant) => (
                <button
                    type="button"
                    role={menu ? "menuitem" : undefined}
                    key={assistant.id}
                    onClick={() => onSelect(assistant)}
                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-gray-800 hover:bg-gray-100 focus:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
                >
                    <ColleagueAvatar
                        entityId={assistant.id}
                        variant={assistant.avatar}
                        className="h-6 w-6 shrink-0"
                        animated={false}
                    />
                    <span className="min-w-0">
                        <span className="block break-words">
                            {assistant.name}
                        </span>
                        {assistant.description && (
                            <span className="line-clamp-2 break-words text-xs text-gray-600 dark:text-gray-300">
                                {assistant.description}
                            </span>
                        )}
                    </span>
                </button>
            ))}
            {result.isLoading && (
                <p role="status" className="p-2 text-sm">
                    {t("assistantDirectory.loading")}
                </p>
            )}
            {result.error && (
                <p role="alert" className="p-2 text-sm">
                    {t("colleagues.error")}
                </p>
            )}
            {result.data?.total === 0 &&
                !result.data.groups?.team &&
                !result.data.groups?.public && (
                    <p role="status" className="p-2 text-sm">
                        {t("assistantDirectory.noMatches")}
                    </p>
                )}
            {(offset > 0 || result.data?.nextOffset != null) && (
                <div className="flex justify-between gap-2 text-sm">
                    <button
                        type="button"
                        disabled={!offset || result.isFetching}
                        onClick={() => setOffset(Math.max(0, offset - 20))}
                        className="min-h-10 px-2 disabled:opacity-40"
                    >
                        {t("assistantDirectory.previous")}
                    </button>
                    <button
                        type="button"
                        disabled={
                            result.data?.nextOffset == null || result.isFetching
                        }
                        onClick={() => setOffset(result.data.nextOffset)}
                        className="min-h-10 px-2 disabled:opacity-40"
                    >
                        {t("assistantDirectory.next")}
                    </button>
                </div>
            )}
        </>
    );
}
function GroupPage({ group, options, onSelect, menu }) {
    const [offset, setOffset] = useState(0);
    const result = useAssistantDirectory({
        ...options,
        group,
        offset,
        limit: 20,
    });
    return (
        <AssistantPageRows {...{ result, offset, setOffset, onSelect, menu }} />
    );
}
export default function AssistantBrowseGroups({
    counts,
    options,
    onSelect,
    menu = false,
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(null);
    return ["team", "public"].map(
        (group) =>
            counts?.[group] > 0 && (
                <div
                    key={group}
                    className="border-t border-gray-200 dark:border-gray-700"
                >
                    <button
                        type="button"
                        aria-expanded={open === group}
                        onClick={() => setOpen(open === group ? null : group)}
                        className="flex min-h-10 w-full items-center gap-2 rounded px-2 py-1 text-start text-sm font-medium text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
                    >
                        <span
                            aria-hidden="true"
                            className={
                                open === group ? "rotate-90" : "rtl:rotate-180"
                            }
                        >
                            ›
                        </span>
                        {t(
                            group === "team"
                                ? "assistantDirectory.teamCreated"
                                : "assistantDirectory.browsePublic",
                            { count: counts[group] },
                        )}
                    </button>
                    {open === group && (
                        <GroupPage {...{ group, options, onSelect, menu }} />
                    )}
                </div>
            ),
    );
}
