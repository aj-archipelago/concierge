"use client";
import { Brain, Check, Loader2, Users } from "lucide-react";
import { SettingsCard, SettingsToggle } from "../portal/SettingsPrimitives";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
    useAgentModels,
    resolveAgentModelForSend,
} from "../../../app/queries/modelMetadata";
import { useSaveColleague } from "../../hooks/useColleagues";
import { normalizeReasoningEffortForModel } from "../../utils/reasoningEffortI18n";
import { ModelThinkingPanel } from "../ModelThinkingControl";

export default function EntityOptions({ entity }) {
    return <Preferences key={entity.id} entity={entity} />;
}

function Preferences({ entity }) {
    const { t } = useTranslation();
    const { data: models = [], redirects } = useAgentModels();
    const save = useSaveColleague();
    const [baseline, setBaseline] = useState(entity);
    const [draft, setDraft] = useState({});
    const [useAsDefault, setUseAsDefault] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const submitting = useRef(false);
    // Accept refreshed values without replacing the fields being edited.
    useEffect(() => {
        setBaseline({
            model: entity.model,
            reasoningEffort: entity.reasoningEffort,
            memoryLearning: entity.memoryLearning,
            autoDelegate: entity.autoDelegate,
            defaultModel: entity.defaultModel,
        });
    }, [
        entity.model,
        entity.reasoningEffort,
        entity.memoryLearning,
        entity.autoDelegate,
        entity.defaultModel,
    ]);
    const normalize = (values) => {
        const model = resolveAgentModelForSend(
            values.model,
            models,
            redirects,
            "cortex-agent-chat",
        );
        return {
            model,
            reasoningEffort: normalizeReasoningEffortForModel(
                models.find((m) => m.modelId === model),
                values.reasoningEffort,
            ),
            memoryLearning: values.memoryLearning ?? true,
            autoDelegate: values.autoDelegate ?? true,
        };
    };
    const saved = normalize(baseline);
    const selected = normalize({ ...baseline, ...draft });
    const changes = Object.fromEntries(
        Object.keys(draft)
            .filter((key) => selected[key] !== saved[key])
            .map((key) => [key, selected[key]]),
    );
    if (useAsDefault && selected.model !== baseline.defaultModel)
        changes.defaultModel = selected.model;
    const dirty = Object.keys(changes).length > 0;
    const pending = status === "saving";
    useEffect(() => {
        if (!dirty) return;
        const warn = (event) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    function update(changes) {
        setDraft((current) => ({ ...current, ...changes }));
        setStatus("");
        setError("");
    }
    async function commit() {
        if (!dirty || submitting.current) return;
        submitting.current = true;
        setStatus("saving");
        setError("");
        try {
            const result = await save.mutateAsync({
                id: entity.id,
                ...changes,
            });
            setBaseline({ ...baseline, ...changes, ...result });
            setDraft({});
            setUseAsDefault(false);
            setStatus("saved");
        } catch (err) {
            setError(err.response?.data?.error || t("colleagues.error"));
            setStatus("");
        } finally {
            submitting.current = false;
        }
    }
    return (
        <div className="space-y-4 text-gray-900 dark:text-gray-100">
            <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">
                {t("colleagues.optionsNote")}
            </p>
            <ModelThinkingPanel
                models={models}
                modelId={selected.model}
                reasoningEffort={selected.reasoningEffort}
                disabled={pending}
                onChange={update}
            />
            {entity.useMemory !== false && (
                <SettingsCard icon={Brain} title={t("Memory")}>
                    <SettingsToggle
                        label={t("colleagues.learnMemory")}
                        description={t("portal_memory_learning_description")}
                        checked={selected.memoryLearning}
                        disabled={pending}
                        onChange={(event) =>
                            update({ memoryLearning: event.target.checked })
                        }
                    />
                </SettingsCard>
            )}
            {entity.kind === "personal" && (
                <SettingsCard
                    icon={Users}
                    title={t("colleagues.collaboration")}
                >
                    <SettingsToggle
                        label={t("colleagues.autoDelegate")}
                        description={t("colleagues.autoDelegateDescription")}
                        checked={selected.autoDelegate}
                        disabled={pending}
                        onChange={(event) =>
                            update({ autoDelegate: event.target.checked })
                        }
                    />
                </SettingsCard>
            )}
            {entity.kind === "colleague" && entity.editable && (
                <SettingsToggle
                    label={t("assistantDirectory.defaultModel")}
                    description={t("assistantProfile.defaultModelHint")}
                    checked={useAsDefault}
                    disabled={pending || !models.length}
                    onChange={(event) => {
                        setUseAsDefault(event.target.checked);
                        setStatus("");
                        setError("");
                    }}
                />
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
                <Button
                    type="button"
                    onClick={commit}
                    disabled={!dirty || pending}
                    className="min-h-11 rounded-xl bg-gray-950 text-white hover:bg-sky-800 dark:bg-sky-200 dark:text-gray-950 dark:hover:bg-sky-100"
                >
                    {pending && (
                        <Loader2
                            aria-hidden="true"
                            className="me-2 h-4 w-4 animate-spin"
                        />
                    )}
                    {t(
                        pending
                            ? "assistantProfile.saving"
                            : "assistantProfile.save",
                    )}
                </Button>
                {dirty && (
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={pending}
                        className="min-h-11 rounded-xl"
                        onClick={() => {
                            setDraft({});
                            setUseAsDefault(false);
                            setError("");
                            setStatus("");
                        }}
                    >
                        {t("Discard")}
                    </Button>
                )}
                <p
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"
                >
                    {status === "saved" && (
                        <Check
                            aria-hidden="true"
                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        />
                    )}
                    {t(
                        pending
                            ? "assistantProfile.saving"
                            : dirty
                              ? "assistantProfile.unsaved"
                              : status === "saved"
                                ? "assistantProfile.saved"
                                : "assistantProfile.noChanges",
                    )}
                </p>
            </div>
            {error && (
                <p
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                >
                    {error}
                </p>
            )}
        </div>
    );
}
