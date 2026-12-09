"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { Button } from "@/components/ui/button";

export default function AssistantTaskConnections({ id }) {
    const { t } = useTranslation();
    const url = `/api/colleagues/${id}/task-connections`;
    const cache = useQueryClient();
    const queryKey = ["assistant-task-connections", id];
    const { data, isLoading, isError } = useQuery({
        queryKey,
        queryFn: async () => (await axios.get(url)).data,
    });
    const [draft, setDraft] = useState(null);
    const selected = draft ?? data?.connectorKeys ?? [];
    const mutation = useMutation({
        mutationFn: async () =>
            (await axios.put(url, { connectorKeys: selected })).data,
        onSuccess: (updated) => {
            cache.setQueryData(queryKey, updated);
            setDraft(null);
        },
    });
    if (isLoading) return <p>{t("Loading...")}</p>;
    if (isError)
        return (
            <p role="alert" className="text-red-700 dark:text-red-300">
                {t("Could not load Assistant connections")}
            </p>
        );
    return (
        <div className="space-y-2">
            <p>
                {t(
                    "Anyone who can run this Assistant in a Task can use the connections you attach here.",
                )}
            </p>
            {Array.from(new Set([...(data?.available || []), ...selected])).map(
                (key) => (
                    <label
                        key={key}
                        className="flex min-h-10 items-center gap-2"
                    >
                        <input
                            type="checkbox"
                            checked={selected.includes(key)}
                            onChange={(event) =>
                                setDraft(
                                    event.target.checked
                                        ? [...selected, key]
                                        : selected.filter((k) => k !== key),
                                )
                            }
                        />
                        {key}
                    </label>
                ),
            )}
            <Button
                type="button"
                disabled={draft === null || mutation.isPending}
                onClick={() => mutation.mutate()}
            >
                {t("Save connections")}
            </Button>
            {mutation.isError && (
                <p role="alert" className="text-red-700 dark:text-red-300">
                    {mutation.error.response?.data?.error || t("Failed")}
                </p>
            )}
            {mutation.isSuccess && draft === null && (
                <p role="status">{t("Saved")}</p>
            )}
        </div>
    );
}
