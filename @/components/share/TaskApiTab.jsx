"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function TaskApiTab({ taskId }) {
    const { t } = useTranslation();
    const cache = useQueryClient();
    const url = `/api/automations/${taskId}/endpoints`;
    const queryKey = ["task-endpoints", taskId];
    const { data, isLoading, isError } = useQuery({
        queryKey,
        queryFn: async () => (await axios.get(url)).data,
    });
    const [name, setName] = useState("");
    const [keys, setKeys] = useState([]);
    const [attached, setAttached] = useState(null);
    const assistantKeys = attached ?? data?.assistantConnectorKeys ?? [];
    const change = useMutation({
        mutationFn: async ({
            method,
            pathwayName,
            connectorKeys,
            assistantConnectorKeys,
        }) =>
            axios({
                url,
                method,
                data: { pathwayName, connectorKeys, assistantConnectorKeys },
            }),
        onSuccess: async () => {
            setName("");
            setKeys([]);
            setAttached(null);
            await cache.invalidateQueries({ queryKey });
        },
    });
    if (isLoading) return <p>{t("Loading...")}</p>;
    if (isError)
        return (
            <p role="alert" className="text-red-700 dark:text-red-300">
                {t("Could not load Task endpoints")}
            </p>
        );
    const endpoints = data?.endpoints || [];
    function edit(value) {
        setName(value);
        setAttached(
            endpoints.find((e) => e.pathwayName === value)
                ?.assistantConnectorKeys ?? null,
        );
        setKeys(
            endpoints.find((e) => e.pathwayName === value)?.connectorKeys || [],
        );
    }
    return (
        <section className="space-y-3 text-sm">
            <p>
                {t(
                    "Anyone with API access can run this Task with the selected connections. Use an existing Workspace pathway name to take over its calls.",
                )}
            </p>
            {endpoints.map((e) => (
                <div
                    key={e.pathwayName}
                    className="space-y-1 rounded-md border p-2 dark:border-gray-700"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                            type="button"
                            className="min-h-10 break-all text-start font-medium underline"
                            onClick={() => edit(e.pathwayName)}
                        >
                            {e.pathwayName}
                        </button>
                        <Button
                            type="button"
                            variant="ghost"
                            disabled={change.isPending}
                            onClick={() =>
                                change.mutate({
                                    method: "delete",
                                    pathwayName: e.pathwayName,
                                })
                            }
                        >
                            {t("Unpublish")}
                        </Button>
                    </div>
                    <code dir="ltr" className="block select-all break-all">
                        {e.url}
                    </code>
                    <pre
                        dir="ltr"
                        className="overflow-x-auto whitespace-pre-wrap break-all text-xs"
                    >
                        {e.query}
                    </pre>
                </div>
            ))}
            <label className="block">
                {t("Pathway name")}
                <Input
                    value={name}
                    onChange={(e) => edit(e.target.value)}
                    maxLength={128}
                    list="task-pathway-names"
                />
            </label>
            <datalist id="task-pathway-names">
                {data?.workspaces?.map((w) => (
                    <option key={w} value={w} />
                ))}
            </datalist>
            {!!data?.assistantConnectorKeys?.length && (
                <fieldset>
                    <legend>{t("Assistant connections")}</legend>
                    {data.assistantConnectorKeys.map((key) => (
                        <label
                            key={key}
                            className="flex min-h-10 items-center gap-2"
                        >
                            <input
                                type="checkbox"
                                checked={assistantKeys.includes(key)}
                                onChange={(e) => {
                                    setAttached(
                                        e.target.checked
                                            ? [...assistantKeys, key]
                                            : assistantKeys.filter(
                                                  (k) => k !== key,
                                              ),
                                    );
                                    if (e.target.checked)
                                        setKeys(keys.filter((k) => k !== key));
                                }}
                            />
                            {key}
                        </label>
                    ))}
                </fieldset>
            )}
            {!!data?.connectors?.length && (
                <fieldset>
                    <legend>
                        {t("Connections available to this endpoint")}
                    </legend>
                    {data.connectors.map((key) => (
                        <label
                            key={key}
                            className="flex min-h-10 items-center gap-2"
                        >
                            <input
                                type="checkbox"
                                disabled={assistantKeys.includes(key)}
                                checked={keys.includes(key)}
                                onChange={(e) =>
                                    setKeys(
                                        e.target.checked
                                            ? [...keys, key]
                                            : keys.filter((k) => k !== key),
                                    )
                                }
                            />
                            {key}
                        </label>
                    ))}
                </fieldset>
            )}
            {change.isError && (
                <p role="alert" className="text-red-700 dark:text-red-300">
                    {change.error.response?.data?.error || t("Failed")}
                </p>
            )}
            <Button
                type="button"
                disabled={change.isPending || !name.trim()}
                onClick={() =>
                    change.mutate({
                        method: "put",
                        pathwayName: name.trim(),
                        connectorKeys: keys,
                        assistantConnectorKeys: assistantKeys,
                    })
                }
            >
                {t("Publish Task as API")}
            </Button>
        </section>
    );
}
