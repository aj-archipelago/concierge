"use client";
import { useContext, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import {
    ArrowUpRight,
    Brain,
    ChevronDown,
    FileText,
    Fingerprint,
    Loader2,
    MessageSquare,
    Plus,
    ShieldCheck,
    SlidersHorizontal,
    Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LanguageContext } from "../../contexts/LanguageProvider";
import { usePortal } from "../../contexts/PortalContext";
import ColleagueAvatar, { getEntityWispVariant } from "./ColleagueAvatar";
import EntityOptions from "./EntityOptions";
import AssistantResources from "./AssistantResources";
import { MemoryEditorContent } from "../MemoryEditor";
import { automationWorkState } from "../../utils/taskDesk";

function Section({ icon: Icon, title, description, children, open }) {
    const [opened, setOpened] = useState(!!open);
    return (
        <details
            open={open}
            onToggle={(event) => {
                if (event.currentTarget.open) setOpened(true);
            }}
            className="group border-b border-gray-100 last:border-0 dark:border-gray-800"
        >
            <summary
                onClick={() => setOpened(true)}
                className="flex min-h-20 cursor-pointer list-none items-center gap-4 py-5"
            >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="mt-1 block text-xs leading-5 text-gray-500 dark:text-gray-400">
                        {description}
                    </span>
                </span>
                <ChevronDown className="h-4 w-4 text-gray-400 transition group-open:rotate-180 dark:text-gray-500" />
            </summary>
            <div className="pb-6 text-sm leading-6">
                {opened || open ? children : null}
            </div>
        </details>
    );
}
export default function AssistantProfile({
    assistant,
    user,
    tasks,
    onChat,
    chatBusy,
    onTask,
    onEdit,
    onStatus,
    busy,
    initialSection,
}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const { openPortal } = usePortal();
    const editable = assistant.editable !== false;
    const hasMemory =
        assistant.useMemory !== false && assistant.memoryContextId && user;
    const owner = assistant.kind === "colleague" && assistant.isOwner === true;
    return (
        <section dir={direction} className="space-y-7">
            <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-white p-6 sm:p-8 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
                    <ColleagueAvatar
                        entityId={assistant.id}
                        variant={getEntityWispVariant(assistant)}
                        className="h-16 w-16 shrink-0 sm:h-28 sm:w-28"
                    />
                    <div className="min-w-0">
                        <p className="mb-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
                            {t(
                                assistant.kind === "personal"
                                    ? "taskDesk.yourAssistant"
                                    : "taskDesk.specialist",
                            )}
                        </p>
                        <h2 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
                            {assistant.name}
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-gray-500 dark:text-gray-400">
                            {assistant.description ||
                                t("taskDesk.assistantHint")}
                        </p>
                    </div>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                    <Button
                        onClick={onChat}
                        disabled={chatBusy}
                        className="min-h-11 rounded-xl bg-gray-950 px-5 text-white hover:bg-sky-800 dark:bg-sky-200 dark:text-gray-950 dark:hover:bg-sky-100"
                    >
                        {chatBusy ? (
                            <Loader2 className="me-2 h-4 w-4 animate-spin" />
                        ) : (
                            <MessageSquare className="me-2 h-4 w-4" />
                        )}
                        {t("colleagues.chat")}
                    </Button>
                    <Button
                        variant="outline"
                        onClick={onTask}
                        disabled={assistant.status === "archived"}
                        className="min-h-11 rounded-xl"
                    >
                        <Plus className="me-2 h-4 w-4" />
                        {t("colleagues.giveTask")}
                    </Button>
                </div>
                {assistant.status !== "active" && (
                    <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                        {t(
                            assistant.status === "paused"
                                ? "colleagues.pauseNote"
                                : "colleagues.archiveNote",
                        )}
                    </p>
                )}
            </div>
            <div className="grid gap-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-5">
                    <div className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-gray-900/60">
                        <h3 className="mb-4 flex items-center gap-2 text-base font-semibold">
                            <SlidersHorizontal
                                aria-hidden="true"
                                className="h-4 w-4 text-sky-700 dark:text-sky-300"
                            />
                            {t("assistantProfile.preferences")}
                        </h3>
                        <EntityOptions entity={assistant} />
                    </div>
                    {(editable ||
                        assistant.instructions ||
                        assistant.materialsContext ||
                        hasMemory ||
                        owner) && (
                        <div className="rounded-3xl border border-gray-200 bg-white px-5 sm:px-6 dark:border-gray-800 dark:bg-gray-900/60">
                            {(editable || assistant.instructions) && (
                                <Section
                                    icon={Fingerprint}
                                    title={t("assistantProfile.role")}
                                    description={t("assistantProfile.roleHint")}
                                    open={initialSection === "role"}
                                >
                                    <p className="whitespace-pre-wrap break-words text-gray-600 dark:text-gray-300">
                                        {assistant.instructions ||
                                            t(
                                                "assistantProfile.noInstructions",
                                            )}
                                    </p>
                                    {editable && (
                                        <Button
                                            variant="outline"
                                            className="mt-4 min-h-10"
                                            onClick={onEdit}
                                        >
                                            {t("assistantProfile.editRole")}
                                        </Button>
                                    )}
                                </Section>
                            )}
                            {assistant.materialsContext && (
                                <Section
                                    icon={FileText}
                                    title={t("colleagues.materials")}
                                    description={t(
                                        "assistantProfile.materialsHint",
                                    )}
                                    open={initialSection === "materials"}
                                >
                                    <AssistantResources assistant={assistant} />
                                </Section>
                            )}
                            {hasMemory && (
                                <Section
                                    icon={Brain}
                                    title={t("Memory")}
                                    description={t(
                                        "assistantProfile.memoryHint",
                                    )}
                                    open={initialSection === "memory"}
                                >
                                    <p className="mb-4 text-gray-600 dark:text-gray-300">
                                        {t(
                                            assistant.kind === "personal"
                                                ? "colleagues.personalMemoryNote"
                                                : "colleagues.separateMemoryNote",
                                        )}
                                    </p>
                                    <MemoryEditorContent
                                        entityId={assistant.id}
                                        user={{
                                            ...user,
                                            contextId:
                                                assistant.memoryContextId,
                                        }}
                                        aiName={assistant.name}
                                        onSaved={() => {}}
                                        onClose={() => {}}
                                    />
                                </Section>
                            )}
                            {owner && (
                                <Section
                                    icon={Settings2}
                                    title={t("assistantProfile.manage")}
                                    description={t(
                                        "assistantProfile.manageHint",
                                    )}
                                >
                                    <div className="mt-5 flex flex-wrap gap-2">
                                        <Button
                                            variant="outline"
                                            disabled={busy}
                                            onClick={() =>
                                                onStatus(
                                                    assistant.status ===
                                                        "active"
                                                        ? "paused"
                                                        : "active",
                                                )
                                            }
                                        >
                                            {t(
                                                assistant.status === "active"
                                                    ? "colleagues.pause"
                                                    : "colleagues.resume",
                                            )}
                                        </Button>
                                        {assistant.status !== "archived" && (
                                            <Button
                                                variant="ghost"
                                                disabled={busy}
                                                onClick={() =>
                                                    onStatus("archived")
                                                }
                                            >
                                                {t("colleagues.archive")}
                                            </Button>
                                        )}
                                    </div>
                                    {assistant.directory && (
                                        <p className="mt-4 break-all text-xs text-gray-500 dark:text-gray-400">
                                            {t("colleagues.workspaceNote")}{" "}
                                            <code dir="ltr">
                                                {assistant.directory}
                                            </code>
                                        </p>
                                    )}
                                </Section>
                            )}
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={() => openPortal("capabilities", "connectors")}
                        className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-4 text-start text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                        <ShieldCheck
                            aria-hidden="true"
                            className="h-5 w-5 shrink-0 text-gray-500 dark:text-gray-400"
                        />
                        <span className="flex-1">
                            {t("assistantProfile.connections")}
                        </span>
                        <ArrowUpRight
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0"
                        />
                    </button>
                </div>
                <div className="min-w-0">
                    <div className="mb-4 flex items-center justify-between gap-2">
                        <h3 className="font-semibold">
                            {t("assistantProfile.work")}
                        </h3>
                        <Link
                            href={`/tasks?assignee=${assistant.id}`}
                            className="inline-flex min-h-10 items-center gap-1 text-xs text-sky-700 dark:text-sky-300"
                        >
                            {t("taskDesk.all")}
                            <ArrowUpRight className="h-4 w-4 rtl:-rotate-90" />
                        </Link>
                    </div>
                    <ul className="space-y-3">
                        {tasks.slice(0, 6).map((task) => (
                            <li key={task._id}>
                                <Link
                                    href={`/tasks?automation=${task._id}`}
                                    className="block rounded-2xl border border-gray-200 bg-white p-4 transition hover:border-sky-300 dark:border-gray-800 dark:bg-gray-900/60 dark:hover:border-sky-700"
                                >
                                    <p className="text-sm font-medium">
                                        {task.name}
                                    </p>
                                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                                        {t(
                                            `taskDesk.${automationWorkState(task)}`,
                                        )}
                                    </p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    {!tasks.length && (
                        <div className="rounded-2xl border border-dashed border-gray-200 p-6 text-sm leading-6 text-gray-500 dark:border-gray-700 dark:text-gray-400">
                            {t("colleagues.noTasks")}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
