"use client";
import TaskDesk from "../tasks/TaskDesk";

import { useContext, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import AutomationResultsPanel from "../automations/AutomationResultsPanel";
import AutomationEditor from "../automations/AutomationEditor";
import { getAutomationColleague } from "../../utils/automationColleagues";
import { isAutomationUnread } from "../../utils/automationsUnread";
import { useCurrentEntityTarget } from "../../contexts/CurrentEntityContext";
import { LanguageContext } from "../../contexts/LanguageProvider";
import ColleagueAvatar, { getEntityWispVariant } from "./ColleagueAvatar";

export default function ColleagueAutomations({
    automations,
    colleagues,
    isLoading,
    error,
    lastViewedAt,
    readReceipts,
    markRead,
    view = "recent",
    onCreate,
}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const router = useRouter();
    const pathname = usePathname();
    const search = useSearchParams();
    const requestedId = search.get("automation");
    const assigneeId = search.get("assignee") || "";
    const surfaceRef = useRef(null);
    useEffect(() => {
        surfaceRef.current?.scrollIntoView?.({ block: "start" });
        surfaceRef.current?.focus({ preventScroll: true });
    }, [requestedId, view, assigneeId, isLoading]);
    const isEditing = search.get("edit") === "1";
    const selected = automations.find((task) => task._id === requestedId);
    const assignedColleague =
        selected && getAutomationColleague(selected, colleagues);
    useCurrentEntityTarget(assignedColleague?.id);
    useEffect(() => {
        if (
            !isEditing &&
            selected &&
            typeof markRead === "function" &&
            isAutomationUnread(selected, lastViewedAt, readReceipts)
        ) {
            markRead(selected);
        }
    }, [isEditing, selected, lastViewedAt, readReceipts, markRead]);
    const recent = view === "recent";
    const navigate = (changes) => {
        const params = new URLSearchParams(search.toString());
        params.set("view", view);
        Object.entries(changes).forEach(([key, value]) =>
            value ? params.set(key, value) : params.delete(key),
        );
        router.push(`${pathname}?${params}`, { scroll: false });
    };
    const back = () => navigate({ automation: null, edit: null });
    const backLabel = t(
        recent ? "colleagues.backToRecent" : "colleagues.backToTasks",
    );

    if (isLoading)
        return (
            <div
                role="status"
                className="flex items-center justify-center gap-2 py-20"
            >
                <Loader2 className="h-5 w-5 animate-spin" />
                {t("Loading...")}
            </div>
        );
    if (error)
        return (
            <p
                role="alert"
                className="rounded-2xl bg-red-50 p-5 text-sm text-red-700 dark:bg-red-950 dark:text-red-200"
            >
                {t("colleagues.resultsError")}
            </p>
        );
    if (requestedId)
        return (
            <section
                ref={surfaceRef}
                tabIndex={-1}
                className="mx-auto max-w-4xl space-y-6 outline-none"
                aria-label={t("colleagues.taskDetails")}
            >
                <Button
                    type="button"
                    variant="ghost"
                    className="min-h-10 -ms-3"
                    onClick={back}
                >
                    <ArrowLeft
                        className={`me-2 h-4 w-4 ${direction === "rtl" ? "rotate-180" : ""}`}
                    />
                    {backLabel}
                </Button>
                {!selected ? (
                    <p
                        role="status"
                        className="py-8 text-gray-600 dark:text-gray-400"
                    >
                        {t("colleagues.resultUnavailable")}
                    </p>
                ) : (
                    <>
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <button
                                type="button"
                                disabled={!assignedColleague}
                                className="flex min-h-10 items-center gap-3 rounded-xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                                onClick={() =>
                                    navigate({
                                        view: "team",
                                        entity: assignedColleague.id,
                                        tab: "tasks",
                                        archived:
                                            assignedColleague.status ===
                                            "archived"
                                                ? "1"
                                                : null,
                                        automation: null,
                                        edit: null,
                                    })
                                }
                            >
                                <ColleagueAvatar
                                    entityId={assignedColleague?.id}
                                    variant={getEntityWispVariant(
                                        assignedColleague,
                                    )}
                                    className="h-10 w-10"
                                />
                                <span>
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                                        {t("colleagues.taskWith")}
                                    </span>
                                    <span className="font-medium">
                                        {assignedColleague?.name ||
                                            t(
                                                selected.entityId
                                                    ? "colleagues.unavailableAssignee"
                                                    : "colleagues.personalAssistant",
                                            )}
                                    </span>
                                </span>
                            </button>
                            {!isEditing &&
                                isAutomationUnread(
                                    selected,
                                    lastViewedAt,
                                    readReceipts,
                                ) && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className="min-h-10"
                                        onClick={() => markRead(selected)}
                                    >
                                        <Check className="me-2 h-4 w-4" />
                                        {t("colleagues.markResultRead")}
                                    </Button>
                                )}
                        </div>
                        {isEditing ? (
                            <AutomationEditor
                                key={selected._id}
                                selectedId={selected._id}
                                onDeleted={back}
                                onDone={() =>
                                    navigate({ edit: null, assignee: null })
                                }
                            />
                        ) : (
                            <AutomationResultsPanel
                                key={selected._id}
                                selectedId={selected._id}
                                onEdit={() => navigate({ edit: "1" })}
                            />
                        )}
                    </>
                )}
            </section>
        );

    return (
        <TaskDesk
            automations={automations}
            colleagues={colleagues}
            search={search}
            navigate={navigate}
            onCreate={onCreate}
            lastViewedAt={lastViewedAt}
            readReceipts={readReceipts}
        />
    );
}
