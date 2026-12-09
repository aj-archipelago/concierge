"use client";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AssistantTaskConnections from "./AssistantTaskConnections";
import UserPicker from "@/components/share/UserPicker";

const selectClass =
    "min-h-10 max-w-full rounded-md border border-gray-300 bg-white px-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100";
export default function AssistantResources({ assistant }) {
    const { t } = useTranslation();
    const client = useQueryClient();
    const [connectionsOpen, setConnectionsOpen] = useState(false);
    const [files, setFiles] = useState(null);
    const [sharing, setSharing] = useState(null);
    const [folder, setFolder] = useState("");
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [materialsError, setMaterialsError] = useState(false);
    const [sharingError, setSharingError] = useState(false);
    const [materialsRetry, setMaterialsRetry] = useState(0);
    const [sharingRetry, setSharingRetry] = useState(0);
    const [notice, setNotice] = useState("");
    const [editor, setEditor] = useState(null);
    const [versions, setVersions] = useState(null);
    const base = `/api/colleagues/${assistant.id}`;
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        setNotice("");
        setEditor(null);
        setVersions(null);
        setMaterialsError(false);
        setFiles(null);
        axios
            .get(`${base}/materials`)
            .then(({ data }) => {
                if (active) setFiles(data.files);
            })
            .catch(() => {
                if (active) setMaterialsError(true);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [base, materialsRetry]);
    useEffect(() => {
        let active = true;
        setSharing(null);
        setSharingError(false);
        if (assistant.isOwner) {
            axios
                .get(`${base}/sharing`)
                .then(({ data }) => {
                    if (active) setSharing(data);
                })
                .catch(() => {
                    if (active) setSharingError(true);
                });
        }
        return () => {
            active = false;
        };
    }, [base, assistant.isOwner, sharingRetry]);
    async function perform(operation) {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await operation();
            client.invalidateQueries({ queryKey: ["colleagues"] });
            setNotice(t("assistantDirectory.saved"));
        } catch (e) {
            setError(
                e.response?.data?.error || e.message || t("colleagues.error"),
            );
        } finally {
            setBusy(false);
        }
    }
    async function upload(chosen) {
        await perform(async () => {
            const skillFolder = chosen.some((file) =>
                file.webkitRelativePath?.endsWith("/SKILL.md"),
            );
            try {
                for (const file of chosen) {
                    const relative = file.webkitRelativePath || file.name;
                    let path = [folder.trim().replace(/\/+$/, ""), relative]
                        .filter(Boolean)
                        .join("/");
                    if (relative === "SKILL.md" && !folder.trim())
                        path = "skills/custom/SKILL.md";
                    else if (
                        skillFolder &&
                        !folder.trim() &&
                        !relative.startsWith("skills/")
                    )
                        path = `skills/${relative}`;
                    const body = new FormData();
                    body.append("file", file);
                    const current = (
                        await axios.get(
                            `${base}/materials?path=${encodeURIComponent(path)}`,
                        )
                    ).data;
                    await axios.post(
                        `${base}/materials?path=${encodeURIComponent(path)}`,
                        body,
                        { headers: { "If-Match": current.revision } },
                    );
                }
            } finally {
                try {
                    setFiles((await axios.get(`${base}/materials`)).data.files);
                    setMaterialsError(false);
                } catch (e) {
                    setFiles(null);
                    setMaterialsError(true);
                    throw e;
                } finally {
                    client.invalidateQueries({ queryKey: ["colleagues"] });
                }
            }
        });
    }
    async function openMaterial(path) {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const { data } = await axios.get(
                `${base}/materials?path=${encodeURIComponent(path)}`,
            );
            setEditor({
                ...data,
                content: data.content ?? "",
                original: data.content ?? "",
            });
            setVersions(null);
        } catch (e) {
            setError(
                e.response?.data?.error ||
                    t("assistantDirectory.materialsLoadError"),
            );
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="space-y-7">
            {assistant.isOwner && (
                <details
                    onToggle={(event) =>
                        setConnectionsOpen(event.currentTarget.open)
                    }
                >
                    <summary className="min-h-10 cursor-pointer">
                        {t("Task connections")}
                    </summary>
                    {connectionsOpen && (
                        <AssistantTaskConnections
                            key={assistant.id}
                            id={assistant.id}
                        />
                    )}
                </details>
            )}
            {error && (
                <p
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                >
                    {error}
                </p>
            )}
            {notice && (
                <p
                    role="status"
                    className="text-sm text-emerald-700 dark:text-emerald-300"
                >
                    {notice}
                </p>
            )}
            <section className="space-y-3">
                <p className="text-sm text-gray-600 dark:text-gray-400">
                    {t("assistantDirectory.materialsHelp")}
                </p>
                {materialsError ? (
                    <div className="space-y-3">
                        <p
                            role="alert"
                            className="text-sm text-red-700 dark:text-red-300"
                        >
                            {t("assistantDirectory.materialsLoadError")}
                        </p>
                        <Button
                            variant="outline"
                            className="min-h-10"
                            onClick={() =>
                                setMaterialsRetry((value) => value + 1)
                            }
                        >
                            {t("assistantDirectory.retryMaterials")}
                        </Button>
                    </div>
                ) : loading ? (
                    <p role="status">{t("Loading...")}</p>
                ) : (
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                        {files?.map((file) => (
                            <li
                                key={file.path}
                                className="flex min-w-0 items-center gap-3 py-2 text-sm"
                            >
                                <button
                                    type="button"
                                    className="min-h-10 min-w-0 flex-1 break-all text-start text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
                                    dir="auto"
                                    disabled={busy}
                                    onClick={() => openMaterial(file.path)}
                                >
                                    {file.path}
                                </button>
                                {assistant.editable && (
                                    <Button
                                        variant="ghost"
                                        disabled={
                                            busy || loading || materialsError
                                        }
                                        aria-label={`${t("Delete")} ${file.path}`}
                                        onClick={() => {
                                            if (
                                                window.confirm(
                                                    t(
                                                        "assistantDirectory.deleteMaterial",
                                                    ),
                                                )
                                            )
                                                perform(async () => {
                                                    const current = (
                                                        await axios.get(
                                                            `${base}/materials?path=${encodeURIComponent(file.path)}`,
                                                        )
                                                    ).data;
                                                    await axios.delete(
                                                        `${base}/materials?path=${encodeURIComponent(file.path)}`,
                                                        {
                                                            headers: {
                                                                "If-Match":
                                                                    current.revision,
                                                            },
                                                        },
                                                    );
                                                    if (
                                                        editor?.path ===
                                                        file.path
                                                    )
                                                        setEditor(null);
                                                    setFiles((previous) =>
                                                        previous.filter(
                                                            (f) =>
                                                                f.path !==
                                                                file.path,
                                                        ),
                                                    );
                                                });
                                        }}
                                    >
                                        {t("Delete")}
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                {!loading && files?.length === 0 && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        {t("assistantDirectory.noMaterials")}
                    </p>
                )}
                {editor && (
                    <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                        <label className="block space-y-1 text-sm">
                            <span>{t("assistantDirectory.materialPath")}</span>
                            <Input
                                value={editor.path}
                                dir="auto"
                                disabled={busy || editor.exists}
                                onChange={(e) =>
                                    setEditor({
                                        ...editor,
                                        path: e.target.value,
                                    })
                                }
                            />
                        </label>
                        {editor.editableText || !editor.exists ? (
                            <label className="block space-y-1 text-sm">
                                <span>
                                    {t("assistantDirectory.materialContent")}
                                </span>
                                <textarea
                                    dir="auto"
                                    className="min-h-64 w-full rounded-lg border border-gray-300 bg-white p-3 font-mono text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                                    value={editor.content}
                                    readOnly={!assistant.editable}
                                    disabled={busy}
                                    onChange={(e) =>
                                        setEditor({
                                            ...editor,
                                            content: e.target.value,
                                        })
                                    }
                                />
                            </label>
                        ) : (
                            <p className="text-sm text-gray-600 dark:text-gray-400">
                                {t("assistantDirectory.downloadMaterialHelp")}
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            {assistant.editable &&
                                (editor.editableText || !editor.exists) && (
                                    <Button
                                        disabled={
                                            busy ||
                                            !editor.path ||
                                            (editor.exists &&
                                                editor.content ===
                                                    editor.original)
                                        }
                                        onClick={() =>
                                            perform(async () => {
                                                const { data } =
                                                    await axios.put(
                                                        `${base}/materials`,
                                                        {
                                                            path: editor.path,
                                                            content:
                                                                editor.content,
                                                            expectedRevision:
                                                                editor.revision,
                                                        },
                                                    );
                                                setEditor({
                                                    ...editor,
                                                    exists: true,
                                                    editableText: true,
                                                    revision: data.revision,
                                                    original: editor.content,
                                                });
                                                setFiles(
                                                    (
                                                        await axios.get(
                                                            `${base}/materials`,
                                                        )
                                                    ).data.files,
                                                );
                                                setVersions(null);
                                            })
                                        }
                                    >
                                        {t("assistantDirectory.saveMaterial")}
                                    </Button>
                                )}
                            <Button
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                    setEditor(null);
                                    setVersions(null);
                                }}
                            >
                                {t(
                                    assistant.editable
                                        ? "assistantDirectory.discardMaterial"
                                        : "Close",
                                )}
                            </Button>
                            {editor.downloadUrl && (
                                <a
                                    href={editor.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-10 items-center px-3 text-sm text-sky-700 dark:text-sky-300"
                                >
                                    {t("Download")}
                                </a>
                            )}
                            {assistant.editable && editor.exists && (
                                <Button
                                    variant="ghost"
                                    disabled={busy}
                                    onClick={async () => {
                                        setBusy(true);
                                        try {
                                            setVersions(
                                                (
                                                    await axios.get(
                                                        `${base}/materials?path=${encodeURIComponent(editor.path)}&history=true`,
                                                    )
                                                ).data.versions,
                                            );
                                        } catch {
                                            setError(
                                                t(
                                                    "assistantDirectory.materialsLoadError",
                                                ),
                                            );
                                        } finally {
                                            setBusy(false);
                                        }
                                    }}
                                >
                                    {t("assistantDirectory.materialHistory")}
                                </Button>
                            )}
                        </div>
                        {versions && (
                            <div className="space-y-2 text-sm">
                                {!versions.length && (
                                    <p>
                                        {t(
                                            "assistantDirectory.noMaterialHistory",
                                        )}
                                    </p>
                                )}
                                {versions.map((version, index) => (
                                    <div
                                        key={`${version.revision}-${index}`}
                                        className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-2 dark:border-gray-700"
                                    >
                                        <span dir="auto">
                                            {new Date(
                                                version.savedAt,
                                            ).toLocaleString()}{" "}
                                            · {version.summary}
                                        </span>
                                        <Button
                                            variant="outline"
                                            disabled={busy}
                                            onClick={() => {
                                                setEditor({
                                                    ...editor,
                                                    content: version.content,
                                                    editableText: true,
                                                });
                                                setVersions(null);
                                            }}
                                        >
                                            {t(
                                                "assistantDirectory.useMaterialVersion",
                                            )}
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            {t("assistantDirectory.materialSaveHelp")}
                        </p>
                    </div>
                )}
                {assistant.editable && (
                    <div className="space-y-3 rounded-xl bg-gray-50 p-4 dark:bg-gray-800">
                        <label className="block space-y-1 text-sm">
                            <span>{t("assistantDirectory.folder")}</span>
                            <Input
                                value={folder}
                                onChange={(e) => setFolder(e.target.value)}
                                placeholder="skills/research"
                                disabled={busy || loading || materialsError}
                            />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <Button
                                variant="outline"
                                disabled={busy || loading || materialsError}
                                onClick={() => {
                                    setEditor({
                                        path: "skills/new-skill/SKILL.md",
                                        content: "",
                                        original: "",
                                        revision: "missing",
                                        exists: false,
                                    });
                                    setVersions(null);
                                    setNotice("");
                                }}
                            >
                                {t("assistantDirectory.writeMaterial")}
                            </Button>
                            <label className="min-h-10 cursor-pointer focus-within:ring-2 focus-within:ring-sky-500 rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600">
                                <span>{t("assistantDirectory.upload")}</span>
                                <input
                                    className="sr-only"
                                    type="file"
                                    multiple
                                    disabled={busy || loading || materialsError}
                                    onChange={(e) => {
                                        const chosen = Array.from(
                                            e.target.files || [],
                                        );
                                        e.target.value = "";
                                        upload(chosen);
                                    }}
                                />
                            </label>
                            <label className="min-h-10 cursor-pointer focus-within:ring-2 focus-within:ring-sky-500 rounded-md border border-gray-300 px-3 py-2 text-sm dark:border-gray-600">
                                <span>
                                    {t("assistantDirectory.uploadFolder")}
                                </span>
                                <input
                                    className="sr-only"
                                    type="file"
                                    multiple
                                    webkitdirectory=""
                                    disabled={busy || loading || materialsError}
                                    onChange={(e) => {
                                        const chosen = Array.from(
                                            e.target.files || [],
                                        );
                                        e.target.value = "";
                                        upload(chosen);
                                    }}
                                />
                            </label>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            {t("assistantDirectory.skillHelp")}
                        </p>
                    </div>
                )}
            </section>
            {sharingError && (
                <section className="space-y-3 border-t border-gray-200 pt-5 dark:border-gray-700">
                    <h3 className="font-semibold">
                        {t("assistantDirectory.sharing")}
                    </h3>
                    <p
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-300"
                    >
                        {t("assistantDirectory.sharingLoadError")}
                    </p>
                    <Button
                        variant="outline"
                        className="min-h-10"
                        onClick={() => setSharingRetry((value) => value + 1)}
                    >
                        {t("assistantDirectory.retrySharing")}
                    </Button>
                </section>
            )}
            {sharing && (
                <section className="space-y-3 border-t border-gray-200 pt-5 dark:border-gray-700">
                    <h3 className="font-semibold">
                        {t("assistantDirectory.sharing")}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                        {t("assistantDirectory.sharingHelp")}
                    </p>
                    <select
                        aria-label={t("assistantDirectory.visibility")}
                        className={selectClass}
                        disabled={busy}
                        value={sharing.visibility}
                        onChange={(e) =>
                            setSharing({
                                ...sharing,
                                visibility: e.target.value,
                            })
                        }
                    >
                        {["private", "public"].map((v) => (
                            <option key={v} value={v}>
                                {t(`assistantDirectory.${v}`)}
                            </option>
                        ))}
                    </select>
                    <fieldset disabled={busy}>
                        <UserPicker
                            excludeIds={sharing.recipients.map((e) => e.userId)}
                            onSelect={(user) =>
                                setSharing((previous) => ({
                                    ...previous,
                                    recipients: [
                                        ...previous.recipients,
                                        {
                                            userId: String(user._id),
                                            name: user.name,
                                            username: user.username,
                                            role: "viewer",
                                        },
                                    ],
                                }))
                            }
                        />
                    </fieldset>
                    {sharing.recipients.map((person) => (
                        <div
                            key={person.userId}
                            className="flex flex-wrap items-center gap-2 text-sm"
                        >
                            <span className="min-w-0 flex-1 break-words">
                                {person.name || person.username}
                            </span>
                            <select
                                aria-label={`${t("assistantDirectory.role")} ${person.name}`}
                                className={selectClass}
                                disabled={busy}
                                value={person.role}
                                onChange={(e) =>
                                    setSharing({
                                        ...sharing,
                                        recipients: sharing.recipients.map(
                                            (p) =>
                                                p.userId === person.userId
                                                    ? {
                                                          ...p,
                                                          role: e.target.value,
                                                      }
                                                    : p,
                                        ),
                                    })
                                }
                            >
                                {["viewer", "editor"].map((role) => (
                                    <option key={role} value={role}>
                                        {t(`assistantDirectory.${role}`)}
                                    </option>
                                ))}
                            </select>
                            <Button
                                variant="ghost"
                                disabled={busy}
                                aria-label={`${t("Remove")} ${person.name}`}
                                onClick={() =>
                                    setSharing({
                                        ...sharing,
                                        recipients: sharing.recipients.filter(
                                            (p) => p.userId !== person.userId,
                                        ),
                                    })
                                }
                            >
                                {t("Remove")}
                            </Button>
                        </div>
                    ))}
                    <Button
                        disabled={busy}
                        onClick={() =>
                            perform(() => axios.put(`${base}/sharing`, sharing))
                        }
                    >
                        {t("assistantDirectory.saveSharing")}
                    </Button>
                </section>
            )}
        </div>
    );
}
