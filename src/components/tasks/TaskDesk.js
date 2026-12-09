"use client";
import { useContext, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
    ArrowUpRight,
    ArrowRight,
    Search,
    X,
    CalendarDays,
    CheckCircle2,
    Circle,
    Clock3,
    MessageSquare,
    Sparkles,
    Users,
    Loader2,
} from "lucide-react";
import { AuthContext } from "../../App";
import { LanguageContext } from "../../contexts/LanguageProvider";
import { useAssistantTeams } from "../../hooks/useAssistantTeams";
import {
    TASK_FILTERS,
    automationWorkState,
    teamWorkState,
    assistantLabel,
} from "../../utils/taskDesk";
import {
    getAutomationColleague,
    automationBelongsToColleague,
} from "../../utils/automationColleagues";
import { isAutomationUnread } from "../../utils/automationsUnread";
import { teamCurrentWork } from "../../utils/assistantTeamStatus";
import { describeSchedule } from "../automations/ScheduleSummary";
import ColleagueMessages from "../colleagues/ColleagueMessages";
import ColleagueAvatar, {
    getEntityWispVariant,
} from "../colleagues/ColleagueAvatar";
import axios from "../../../app/utils/axios-client";

const stateStyle = {
    "needs-you":
        "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
    working: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-200",
    scheduled:
        "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-200",
    done: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200",
    drafts: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300",
};
const icons = {
    "needs-you": MessageSquare,
    working: Loader2,
    scheduled: CalendarDays,
    done: CheckCircle2,
    drafts: Circle,
};
const statePriority = {
    "needs-you": 0,
    working: 1,
    scheduled: 2,
    done: 3,
    drafts: 4,
};
export default function TaskDesk({
    automations,
    colleagues,
    search,
    navigate,
    onCreate,
    lastViewedAt,
    readReceipts,
}) {
    const { t } = useTranslation();
    const { user } = useContext(AuthContext);
    const { direction, language } = useContext(LanguageContext);
    const cache = useQueryClient();
    const [query, setQuery] = useState("");
    const [dismissed, setDismissed] = useState(false);
    const [dismissError, setDismissError] = useState(false);
    const [dismissing, setDismissing] = useState(false);
    const filter = TASK_FILTERS.includes(search.get("status"))
        ? search.get("status")
        : "all";
    const assigneeId = search.get("assignee") || "";
    const assignee = colleagues.find((a) => a.id === assigneeId);
    const teamsQuery = useAssistantTeams({
        status:
            filter === "working"
                ? "active"
                : filter === "done"
                  ? "history"
                  : "all",
        enabled: !["scheduled", "drafts"].includes(filter),
    });
    const teams =
        teamsQuery.data?.pages?.flatMap((page) => page.teams || []) || [];
    const personal = colleagues.find(
        (a) => a.kind === "personal" || a.id === user?.personalEntityId,
    );
    const rows = [
        ...automations
            .filter(
                (task) =>
                    !assigneeId || automationBelongsToColleague(task, assignee),
            )
            .map((task) => ({
                id: task._id,
                name: task.name,
                state: automationWorkState(task),
                assistant: getAutomationColleague(task, colleagues),
                description: task.enabled
                    ? describeSchedule(
                          t,
                          task.schedule,
                          task.timezone,
                          language,
                      )
                    : task.description,
                date: task.lastRunAt || task.updatedAt,
                href: null,
                unread: isAutomationUnread(task, lastViewedAt, readReceipts),
            })),
        ...teams
            .filter(
                (team) =>
                    !assigneeId ||
                    team.members?.some((m) => m.assistantId === assigneeId),
            )
            .map((team) => ({
                id: team.teamId,
                name: team.title,
                state: teamWorkState(team),
                team,
                description: teamCurrentWork(team, t),
                date: team.updatedAt || team.createdAt,
                href: `/teams/${team.teamId}`,
            })),
    ]
        .filter(
            (row) =>
                (filter === "all" || row.state === filter) &&
                `${row.name} ${row.description || ""} ${row.assistant?.name || ""}`
                    .toLocaleLowerCase()
                    .includes(query.toLocaleLowerCase()),
        )
        .sort(
            (a, b) =>
                statePriority[a.state] - statePriority[b.state] ||
                (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0),
        );
    async function dismiss() {
        setDismissing(true);
        setDismissError(false);
        try {
            await axios.put("/api/users/me", { tasksWelcomeDismissed: true });
            setDismissed(true);
            cache.invalidateQueries({ queryKey: ["currentUser"] });
        } catch {
            setDismissError(true);
        } finally {
            setDismissing(false);
        }
    }
    return (
        <div dir={direction} className="task-desk pb-10">
            {!dismissed && !user?.tasksWelcomeDismissedAt && (
                <div className="mb-6 flex items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
                    <Sparkles className="mt-2 h-4 w-4 shrink-0" />
                    <div className="flex-1 py-1.5">
                        <p>{t("taskDesk.migration")}</p>
                        <div className="mt-1 flex flex-wrap gap-x-4">
                            <Link
                                className="inline-flex min-h-10 items-center underline underline-offset-4"
                                href="/tasks?status=scheduled"
                            >
                                {t("taskDesk.viewSchedules")}
                            </Link>
                            <Link
                                className="inline-flex min-h-10 items-center underline underline-offset-4"
                                href="/help/guides/using-automations"
                            >
                                {t("taskDesk.guide")}
                            </Link>
                        </div>
                        {dismissError && (
                            <p role="alert">{t("taskDesk.dismissError")}</p>
                        )}
                    </div>
                    <button
                        aria-label={t("Dismiss")}
                        disabled={dismissing}
                        onClick={dismiss}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-sky-100 focus-visible:ring-2 focus-visible:ring-sky-500 dark:hover:bg-sky-900"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}
            <section className="relative isolate mb-6 overflow-hidden rounded-3xl border border-gray-200/80 bg-white px-6 py-6 sm:px-8 dark:border-gray-800 dark:bg-gray-900">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -end-16 -top-24 -z-10 h-80 w-80 rounded-full bg-sky-100/70 blur-3xl dark:bg-sky-900/25"
                />
                <div className="flex items-center gap-8">
                    <div className="min-w-0 flex-1">
                        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-300">
                            {t("taskDesk.eyebrow")}
                        </p>
                        <h2 className="max-w-xl text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
                            {t("taskDesk.headline")}
                        </h2>
                        <p className="mt-3 max-w-xl text-sm leading-6 text-gray-600 dark:text-gray-400">
                            {t("taskDesk.intro")}
                        </p>
                    </div>
                    <ColleagueAvatar
                        entityId={personal?.id}
                        variant={getEntityWispVariant(personal)}
                        className="hidden h-24 w-24 shrink-0 sm:block"
                    />
                </div>
            </section>
            <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_16rem]">
                <section className="min-w-0" aria-label={t("colleagues.tasks")}>
                    <div
                        className="mb-5 flex gap-1 overflow-x-auto border-b border-gray-200 pb-2 dark:border-gray-800"
                        aria-label={t("taskDesk.filter")}
                    >
                        {TASK_FILTERS.map((value) => (
                            <button
                                key={value}
                                aria-pressed={filter === value}
                                onClick={() =>
                                    navigate({
                                        status: value === "all" ? null : value,
                                    })
                                }
                                className={`min-h-10 shrink-0 rounded-xl px-3 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-sky-500 ${filter === value ? "bg-gray-950 text-white dark:bg-gray-100 dark:text-gray-950" : "text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"}`}
                            >
                                {t(`taskDesk.${value}`)}
                            </button>
                        ))}
                    </div>
                    <div className="mb-5 flex flex-wrap gap-3">
                        <label className="relative min-w-0 flex-1 basis-44">
                            <Search className="absolute start-3 top-3 h-4 w-4 text-gray-400 dark:text-gray-500" />
                            <input
                                type="search"
                                aria-label={t("taskDesk.search")}
                                placeholder={t("taskDesk.search")}
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                className="h-10 w-full rounded-xl border border-gray-200 bg-white pe-3 ps-9 text-sm focus:ring-sky-500 dark:border-gray-700 dark:bg-gray-900"
                            />
                        </label>
                        <select
                            value={assigneeId}
                            onChange={(e) =>
                                navigate({ assignee: e.target.value })
                            }
                            aria-label={t("colleagues.resultsFrom")}
                            className="h-10 max-w-full rounded-xl border border-gray-200 bg-white ps-3 pe-8 text-sm dark:border-gray-700 dark:bg-gray-900"
                        >
                            <option value="">{t("taskDesk.everyone")}</option>
                            {colleagues.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {assistantLabel(a, t)}
                                </option>
                            ))}
                        </select>
                    </div>
                    {teamsQuery.isLoading &&
                        !["scheduled", "drafts"].includes(filter) && (
                            <p
                                role="status"
                                className="mb-4 text-sm text-gray-500 dark:text-gray-400"
                            >
                                {t("teams.loading")}
                            </p>
                        )}
                    {teamsQuery.isError && (
                        <p
                            role="alert"
                            className="mb-4 text-sm text-amber-800 dark:text-amber-200"
                        >
                            {t("teams.loadError")}{" "}
                            <button
                                className="min-h-10 px-2 underline"
                                onClick={() => teamsQuery.refetch()}
                            >
                                {t("teams.retry")}
                            </button>
                        </p>
                    )}
                    {["all", "needs-you"].includes(filter) && !query && (
                        <div className="mb-5">
                            <ColleagueMessages
                                colleagues={colleagues}
                                assigneeId={assigneeId}
                            />
                        </div>
                    )}
                    <ul className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900/60">
                        {rows.map((row) => {
                            const Icon = icons[row.state];
                            const content = (
                                <>
                                    <span
                                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${stateStyle[row.state]}`}
                                    >
                                        <Icon
                                            className={`h-4 w-4 ${row.state === "working" ? "motion-safe:animate-pulse" : ""}`}
                                        />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex flex-wrap items-center gap-2">
                                            <span className="break-words text-sm font-semibold sm:text-base">
                                                {row.name}
                                            </span>
                                            {row.unread && (
                                                <span
                                                    className="h-1.5 w-1.5 rounded-full bg-sky-500"
                                                    aria-label={t(
                                                        "colleagues.newResult",
                                                    )}
                                                />
                                            )}
                                        </span>
                                        <span className="mt-1 block line-clamp-2 text-xs leading-5 text-gray-500 dark:text-gray-400">
                                            {row.description ||
                                                (row.team
                                                    ? t("teams.jobs")
                                                    : assistantLabel(
                                                          row.assistant,
                                                          t,
                                                      ))}
                                        </span>
                                        <span className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                                            <span
                                                className={`rounded-md px-2 py-0.5 font-medium ${stateStyle[row.state]}`}
                                            >
                                                {t(`taskDesk.${row.state}`)}
                                            </span>
                                            {row.team ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <Users className="h-3 w-3" />
                                                    {t("teams.jobs")}
                                                </span>
                                            ) : (
                                                row.assistant?.name
                                            )}
                                            {row.date &&
                                                Number.isFinite(
                                                    Date.parse(row.date),
                                                ) && (
                                                    <span>
                                                        ·{" "}
                                                        {new Intl.DateTimeFormat(
                                                            language || "en",
                                                            {
                                                                month: "short",
                                                                day: "numeric",
                                                            },
                                                        ).format(
                                                            new Date(row.date),
                                                        )}
                                                    </span>
                                                )}
                                        </span>
                                    </span>
                                    <ArrowUpRight className="h-4 w-4 shrink-0 text-gray-400 rtl:-rotate-90 dark:text-gray-500" />
                                </>
                            );
                            const className =
                                "flex w-full items-center gap-4 px-4 py-5 text-start transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 sm:px-5 dark:hover:bg-gray-800/60";
                            return (
                                <li
                                    key={`${row.team ? "team" : "task"}-${row.id}`}
                                    className="border-b border-gray-100 last:border-0 dark:border-gray-800"
                                >
                                    {row.href ? (
                                        <Link
                                            href={row.href}
                                            className={className}
                                        >
                                            {content}
                                        </Link>
                                    ) : (
                                        <button
                                            className={className}
                                            onClick={() =>
                                                navigate({
                                                    automation: row.id,
                                                    edit: null,
                                                })
                                            }
                                        >
                                            {content}
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                        {!rows.length && (
                            <li className="px-6 py-14 text-center">
                                <CheckCircle2 className="mx-auto mb-4 h-8 w-8 text-gray-300 dark:text-gray-600" />
                                <h3 className="font-medium">
                                    {t(
                                        query || filter !== "all"
                                            ? "taskDesk.noMatches"
                                            : "taskDesk.empty",
                                    )}
                                </h3>
                                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-gray-500 dark:text-gray-400">
                                    {t(
                                        query || filter !== "all"
                                            ? "taskDesk.noMatchesHint"
                                            : "taskDesk.emptyHint",
                                    )}
                                </p>
                                {filter === "all" && !query && (
                                    <button
                                        onClick={onCreate}
                                        className="mt-4 min-h-10 rounded-xl px-4 text-sm font-medium text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950"
                                    >
                                        {t("taskDesk.newTask")}{" "}
                                        <ArrowRight className="ms-1 inline h-4 w-4 rtl:rotate-180" />
                                    </button>
                                )}
                            </li>
                        )}
                    </ul>
                    {(teamsQuery.hasPreviousPage || teamsQuery.hasNextPage) && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                            <span>{t("taskDesk.teamPages")}</span>
                            <div>
                                <button
                                    disabled={
                                        !teamsQuery.hasPreviousPage ||
                                        teamsQuery.isFetching
                                    }
                                    onClick={teamsQuery.fetchPreviousPage}
                                    className="min-h-10 px-3 disabled:opacity-40"
                                >
                                    {t("assistantDirectory.previous")}
                                </button>
                                <button
                                    disabled={
                                        !teamsQuery.hasNextPage ||
                                        teamsQuery.isFetching
                                    }
                                    onClick={teamsQuery.fetchNextPage}
                                    className="min-h-10 px-3 disabled:opacity-40"
                                >
                                    {t("assistantDirectory.next")}
                                </button>
                            </div>
                        </div>
                    )}
                </section>
                <aside className="space-y-5">
                    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900/60">
                        <div className="mb-4 flex items-center gap-3">
                            <ColleagueAvatar
                                entityId={personal?.id}
                                variant={getEntityWispVariant(personal)}
                                className="h-12 w-12"
                            />
                            <div>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    {t("taskDesk.yourAssistant")}
                                </p>
                                <p className="mt-1 font-semibold">
                                    {personal?.name ||
                                        user?.aiName ||
                                        t("Concierge")}
                                </p>
                            </div>
                        </div>
                        <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">
                            {t("taskDesk.assistantHint")}
                        </p>
                        <Link
                            href={`/assistants?entity=${encodeURIComponent(personal?.id || "")}`}
                            className="mt-4 flex min-h-10 items-center justify-between rounded-xl bg-gray-50 px-3 text-sm font-medium hover:bg-sky-50 dark:bg-gray-800 dark:hover:bg-sky-950"
                        >
                            {t("taskDesk.meetAssistant")}
                            <ArrowUpRight className="h-4 w-4 rtl:-rotate-90" />
                        </Link>
                    </div>
                    <div className="px-1">
                        <div className="flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-gray-300">
                            <Clock3 className="h-4 w-4" />
                            {t("taskDesk.routineTitle")}
                        </div>
                        <p className="mt-2 text-xs leading-6 text-gray-500 dark:text-gray-400">
                            {t("taskDesk.routineHint")}
                        </p>
                        <Link
                            href="/help/guides/using-automations"
                            className="mt-2 inline-flex min-h-10 items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-300"
                        >
                            {t("taskDesk.help")}
                            <ArrowUpRight className="h-3 w-3 rtl:-rotate-90" />
                        </Link>
                    </div>
                </aside>
            </div>
        </div>
    );
}
