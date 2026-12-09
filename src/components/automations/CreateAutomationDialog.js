"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
    ArrowUpRight,
    CalendarDays,
    Check,
    ChevronDown,
    Loader2,
    Paperclip,
    Play,
    Repeat2,
    Sparkles,
    Users,
} from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutosizeTextarea } from "@/components/ui/autosize-textarea";
import { AuthContext } from "../../App";
import { LanguageContext } from "../../contexts/LanguageProvider";
import ColleagueSelect from "../colleagues/ColleagueSelect";
import SchedulePresetChips from "./SchedulePresetChips";
import { applyPreset, getPreset } from "./schedulePresets";
import {
    useCreateAutomation,
    useSuggestAutomation,
} from "../../hooks/useAutomations";
import axios from "../../../app/utils/axios-client";

export default function CreateAutomationDialog({
    open,
    onOpenChange,
    onCreated,
    initialPrompt = "",
    entityId = null,
}) {
    const { t } = useTranslation();
    const { direction } = useContext(LanguageContext);
    const { user } = useContext(AuthContext);
    const cache = useQueryClient();
    const [prompt, setPrompt] = useState("");
    const [name, setName] = useState("");
    const [assignedEntityId, setAssignedEntityId] = useState(entityId);
    const [team, setTeam] = useState(false);
    const [when, setWhen] = useState("now");
    const [runAt, setRunAt] = useState("");
    const [preset, setPreset] = useState("weekday-mornings");
    const [watchPath, setWatchPath] = useState("/workspace/inbox");
    const [producesHtml, setProducesHtml] = useState(false);
    const [criteria, setCriteria] = useState("");
    const [materials, setMaterials] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(null);
    const transaction = useRef({ busy: false, created: null, uploaded: 0 });
    const create = useCreateAutomation();
    const suggest = useSuggestAutomation();
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    useEffect(() => {
        if (!open) return;
        setPrompt(initialPrompt);
        setName("");
        setAssignedEntityId(entityId);
        setTeam(false);
        setWhen("now");
        setRunAt("");
        setProducesHtml(false);
        setCriteria("");
        setMaterials([]);
        setError("");
        setSaved(null);
        transaction.current = { busy: false, created: null, uploaded: 0 };
    }, [open, initialPrompt, entityId]);
    const canSubmit = Boolean(prompt.trim()) && !busy && !suggest.isPending;
    async function suggestDetails() {
        setError("");
        try {
            const result = await suggest.mutateAsync(prompt);
            if (result?.name) setName(result.name);
            // Suggestions never silently change who acts or when work starts.
            if (result?.description) setCriteria(result.description);
        } catch {
            setError(t("taskComposer.suggestError"));
        }
    }
    async function submit(draft = false) {
        if (transaction.current.busy || !prompt.trim()) return;
        if (
            !draft &&
            when === "once" &&
            (!runAt || Date.parse(runAt) <= Date.now())
        ) {
            setError(t("taskComposer.futureTime"));
            return;
        }
        transaction.current.busy = true;
        setBusy(true);
        setError("");
        try {
            let created = transaction.current.created;
            if (!created) {
                const finalName = (
                    name.trim() ||
                    prompt.trim().split(/\s+/).slice(0, 8).join(" ")
                ).slice(0, 120);
                const slug =
                    finalName
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, "")
                        .slice(0, 45) || "task";
                const schedule =
                    when === "repeat"
                        ? applyPreset({}, preset)
                        : when === "once"
                          ? {
                                frequency: "once",
                                runAt: runAt
                                    ? new Date(runAt).toISOString()
                                    : null,
                            }
                          : when === "files"
                            ? { frequency: "files", watchPath }
                            : getPreset("manual").schedule;
                created = await create.mutateAsync({
                    name: finalName,
                    slug: `${slug}-${crypto.randomUUID().slice(0, 8)}`,
                    entityId:
                        assignedEntityId || user?.personalEntityId || null,
                    producesHtml,
                    timezone,
                    // Enable only after materials have been uploaded.
                    enabled: false,
                    schedule,
                    description: prompt.trim().slice(0, 500),
                    content: `# ${finalName}\n\n${prompt.trim()}${criteria.trim() ? `\n\n## Acceptance criteria\n${criteria.trim()}` : ""}${team ? "\n\n## Collaboration\nCoordinate this task. Use the assistant directory and delegation tools to assemble a suitable team when specialists would help. Keep responsibility for the final result and ask the user if essential information is missing." : ""}\n`,
                });
                transaction.current.created = created;
                setSaved(created);
            }
            for (
                let i = transaction.current.uploaded;
                i < materials.length;
                i++
            ) {
                const data = new FormData();
                data.append("file", materials[i]);
                await axios.post(`/api/automations/${created._id}/files`, data);
                transaction.current.uploaded = i + 1;
            }
            if (!draft) {
                if (when === "now") {
                    transaction.current.requestId ||= crypto.randomUUID();
                    await axios.post(`/api/automations/${created._id}/run`, {
                        requestId: transaction.current.requestId,
                    });
                } else
                    await axios.put(`/api/automations/${created._id}`, {
                        enabled: true,
                    });
            }
            cache.invalidateQueries({ queryKey: ["automations"] });
            onCreated?.(created, { customize: draft });
            onOpenChange(false);
        } catch (err) {
            setError(
                `${transaction.current.created ? t("taskComposer.savedError") + " " : ""}${err?.response?.data?.error || t("taskComposer.createError")}`,
            );
        } finally {
            transaction.current.busy = false;
            setBusy(false);
        }
    }
    const disabled = busy || !!saved;
    return (
        <Dialog
            open={open}
            onOpenChange={(value) => {
                if (!busy) onOpenChange(value);
            }}
        >
            <DialogContent
                dir={direction}
                className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-3xl border-gray-200 bg-white p-0 sm:max-w-2xl dark:border-gray-700 dark:bg-gray-950"
            >
                <DialogHeader className="shrink-0 px-6 pt-7 sm:px-8">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-200">
                        <Sparkles className="h-5 w-5" />
                    </div>
                    <DialogTitle className="text-2xl font-semibold tracking-tight">
                        {t("taskComposer.title")}
                    </DialogTitle>
                    <DialogDescription className="leading-6">
                        {t("taskComposer.intro")}
                    </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 space-y-6 overflow-y-auto px-6 pb-4 sm:px-8">
                    <div>
                        <label
                            htmlFor="task-request"
                            className="mb-2 block text-sm font-medium"
                        >
                            {t("taskComposer.what")}
                        </label>
                        <AutosizeTextarea
                            id="task-request"
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            disabled={disabled}
                            placeholder={t("taskComposer.placeholder")}
                            minHeight={130}
                            maxHeight={240}
                            className="rounded-2xl border-gray-200 bg-gray-50/60 p-4 text-base leading-7 focus:ring-sky-500 dark:border-gray-700 dark:bg-gray-900"
                            autoFocus
                        />
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <div className="space-y-3">
                            <p className="text-sm font-medium">
                                {t("taskComposer.who")}
                            </p>
                            <ColleagueSelect
                                value={assignedEntityId}
                                onChange={setAssignedEntityId}
                                disabled={disabled}
                            />
                            <label className="flex min-h-10 items-center gap-2 text-xs leading-5 text-gray-600 dark:text-gray-400">
                                <input
                                    type="checkbox"
                                    checked={team}
                                    disabled={disabled}
                                    onChange={(e) => setTeam(e.target.checked)}
                                    className="h-4 w-4 rounded border-gray-300 text-sky-600 dark:border-gray-600 dark:bg-gray-800"
                                />
                                <Users className="h-4 w-4 shrink-0" />
                                {t("taskComposer.team")}
                            </label>
                        </div>
                        <div className="space-y-3">
                            <p className="text-sm font-medium">
                                {t("taskComposer.when")}
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    ["now", Play],
                                    ["once", CalendarDays],
                                    ["repeat", Repeat2],
                                    ["files", Paperclip],
                                ].map(([value, Icon]) => (
                                    <button
                                        key={value}
                                        disabled={disabled}
                                        aria-pressed={when === value}
                                        onClick={() => setWhen(value)}
                                        className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition focus-visible:ring-2 focus-visible:ring-sky-500 ${when === value ? "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-200" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"}`}
                                    >
                                        <Icon className="h-3.5 w-3.5" />
                                        {t(`taskComposer.${value}`)}
                                    </button>
                                ))}
                            </div>
                            <p className="text-xs leading-5 text-gray-500 dark:text-gray-400">
                                {t(`taskComposer.${when}Hint`)}
                            </p>
                        </div>
                    </div>
                    {when === "repeat" && (
                        <div className="space-y-3 rounded-2xl bg-gray-50 p-4 dark:bg-gray-900">
                            <SchedulePresetChips
                                value={preset}
                                onChange={setPreset}
                                disabled={disabled}
                                showCustom={false}
                                excludeManual
                            />
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {timezone}
                            </p>
                        </div>
                    )}
                    {when === "once" && (
                        <label className="block space-y-2 text-sm">
                            <span>
                                {t("taskComposer.at")} · {timezone}
                            </span>
                            <Input
                                type="datetime-local"
                                dir="ltr"
                                value={runAt}
                                onChange={(e) => setRunAt(e.target.value)}
                                disabled={disabled}
                            />
                        </label>
                    )}
                    {when === "files" && (
                        <label className="block space-y-2 text-sm">
                            <span>{t("colleagues.watchFolder")}</span>
                            <Input
                                value={watchPath}
                                dir="ltr"
                                onChange={(e) => setWatchPath(e.target.value)}
                                disabled={disabled}
                            />
                            <span className="block text-xs leading-5 text-gray-500 dark:text-gray-400">
                                {t("colleagues.watchNote")}
                            </span>
                        </label>
                    )}
                    <details className="group rounded-2xl border border-gray-200 dark:border-gray-800">
                        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium">
                            {t("taskComposer.details")}
                            <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                        </summary>
                        <div className="space-y-4 px-4 pb-4">
                            <label className="block space-y-2 text-sm">
                                <span>{t("Name")}</span>
                                <Input
                                    value={name}
                                    maxLength={120}
                                    disabled={disabled}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder={t("taskComposer.optionalName")}
                                />
                            </label>
                            <label className="block space-y-2 text-sm">
                                <span>{t("taskComposer.criteria")}</span>
                                <AutosizeTextarea
                                    value={criteria}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        setCriteria(e.target.value)
                                    }
                                    minHeight={72}
                                />
                            </label>
                            <label className="block space-y-2 text-sm">
                                <span>{t("taskComposer.materials")}</span>
                                <Input
                                    type="file"
                                    multiple
                                    disabled={disabled}
                                    onChange={(e) =>
                                        setMaterials(
                                            Array.from(e.target.files || []),
                                        )
                                    }
                                    className="min-h-11 py-2"
                                />
                            </label>
                            <label className="flex min-h-10 items-center gap-2 text-sm">
                                <input
                                    type="checkbox"
                                    checked={producesHtml}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        setProducesHtml(e.target.checked)
                                    }
                                />
                                {t("taskComposer.richResult")}
                            </label>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={
                                    disabled ||
                                    !prompt.trim() ||
                                    suggest.isPending
                                }
                                onClick={suggestDetails}
                                className="min-h-10"
                            >
                                <Sparkles className="me-2 h-4 w-4" />
                                {t("taskComposer.suggest")}
                            </Button>
                        </div>
                    </details>
                    {error && (
                        <p
                            role="alert"
                            className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-700 dark:bg-red-950 dark:text-red-200"
                        >
                            {error}
                        </p>
                    )}
                    {saved && !busy && (
                        <button
                            className="min-h-10 text-sm text-sky-700 underline dark:text-sky-300"
                            onClick={() => {
                                onCreated?.(saved, { customize: true });
                                onOpenChange(false);
                            }}
                        >
                            {t("taskComposer.openSaved")}
                        </button>
                    )}
                </div>
                <DialogFooter className="shrink-0 flex-row items-center justify-between gap-3 border-t border-gray-100 bg-gray-50 px-6 py-4 sm:justify-between sm:px-8 dark:border-gray-800 dark:bg-gray-900">
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={!canSubmit}
                        onClick={() => submit(true)}
                        className="min-h-11"
                    >
                        {t("taskComposer.saveDraft")}
                    </Button>
                    <Button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => submit(false)}
                        className="min-h-11 gap-2 rounded-xl bg-gray-950 px-6 text-white hover:bg-sky-800 dark:bg-sky-200 dark:text-gray-950 dark:hover:bg-sky-100"
                    >
                        {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : when === "now" ? (
                            <ArrowUpRight className="h-4 w-4 rtl:-rotate-90" />
                        ) : (
                            <Check className="h-4 w-4" />
                        )}
                        {t(
                            when === "now"
                                ? "taskComposer.start"
                                : "taskComposer.schedule",
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
