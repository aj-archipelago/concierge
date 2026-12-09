import { createHash, randomUUID } from "node:crypto";
import mime from "mime-types";
import State from "../models/assistant-material-state.mjs";
import { requireColleague, colleagueRequest } from "./colleagues.js";
import {
    listMediaFiles,
    uploadBufferToMediaService,
    deleteMediaFile,
} from "./media-service-utils.js";
import { createAppletSharedStorageTarget } from "../../../src/utils/storageTargets.js";
import { resolveAuthorizedMediaRouting } from "./file-route-utils.js";
import { authorizedMediaFetch } from "./cfh-client.mjs";
import { buildMediaHelperFileParams } from "../../../src/utils/storageTargets.js";
import { withStoragePrincipal } from "./storage-grants.mjs";
import { fetchPublicFileBytes } from "./publicMediaUrlValidation.js";

export const MATERIAL_MAX_BYTES = 32 * 1024 * 1024;
export const MATERIAL_TEXT_BYTES = 200000;
export const REFERENCE_EXTENSIONS = [
    ".md",
    ".markdown",
    ".txt",
    ".json",
    ".yaml",
    ".yml",
    ".csv",
    ".tsv",
    ".xml",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".py",
    ".sh",
    ".sql",
    ".css",
    ".html",
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".svg",
];
const TEXT_EXTENSIONS = new Set(
    REFERENCE_EXTENSIONS.filter(
        (ext) =>
            ![
                ".pdf",
                ".doc",
                ".docx",
                ".xls",
                ".xlsx",
                ".ppt",
                ".pptx",
                ".png",
                ".jpg",
                ".jpeg",
                ".webp",
            ].includes(ext),
    ),
);
const fail = (message, status = 400) => {
    throw Object.assign(new Error(message), { status });
};
export function materialPath(value) {
    if (
        typeof value !== "string" ||
        !value ||
        value.length > 512 ||
        [...value].some(
            (char) =>
                char === "\\" ||
                char.charCodeAt(0) < 32 ||
                char.charCodeAt(0) === 127,
        ) ||
        value.startsWith("/") ||
        value.split("/").some((p) => !p || p === "." || p === "..")
    )
        fail("Invalid material path");
    return value;
}
const extension = (path) => `.${path.split(".").pop().toLowerCase()}`;
const isInstruction = (path) =>
    path === "AGENTS.md" ||
    (path.startsWith("skills/") && path.endsWith("/SKILL.md"));
const revision = (bytes) =>
    bytes === null
        ? "missing"
        : createHash("sha256").update(bytes).digest("hex");
const relative = (file) =>
    String(file.blobPath || file.name || "").replace(/^applet-shared\//, "");
export async function materialAccess(user, id, edit = false) {
    const assistant = await requireColleague(user, id);
    if (!/^applet-shared:[a-f0-9]{24}$/i.test(assistant.materialsContext || ""))
        fail("This assistant does not support attached materials");
    if (edit && !assistant.editable)
        fail("Only authors can edit materials", 403);
    return {
        user,
        assistant,
        storageTarget: createAppletSharedStorageTarget(
            assistant.materialsContext.split(":")[1],
        ),
    };
}
async function bytesFor(storageTarget, path) {
    const files = await listMediaFiles({ storageTarget, throwOnError: true });
    const file = files.find((file) => relative(file) === path);
    if (!file) return null;
    const url = file.shortLivedUrl || file.url;
    if (!url) fail("Material is unavailable", 503);
    return fetchPublicFileBytes(url, { maxBytes: MATERIAL_MAX_BYTES });
}
export async function listAssistantMaterials(access) {
    return {
        files: (
            await listMediaFiles({
                storageTarget: access.storageTarget,
                throwOnError: true,
            })
        ).map((file) => ({
            path: relative(file),
            size: file.size || file.fileSize || null,
        })),
        canEdit: access.assistant.editable,
    };
}
export async function readAssistantMaterial(access, path) {
    materialPath(path);
    const files = await listMediaFiles({
        storageTarget: access.storageTarget,
        throwOnError: true,
    });
    const file = files.find((file) => relative(file) === path);
    const downloadUrl = file?.shortLivedUrl || file?.url;
    if (file && !downloadUrl) fail("Material is unavailable", 503);
    const bytes = file
        ? await fetchPublicFileBytes(downloadUrl, {
              maxBytes: MATERIAL_MAX_BYTES,
          })
        : null;
    const editableText =
        bytes !== null &&
        bytes.length <= MATERIAL_TEXT_BYTES &&
        TEXT_EXTENSIONS.has(extension(path));
    return {
        path,
        downloadUrl,
        revision: revision(bytes),
        exists: bytes !== null,
        size: bytes?.length || 0,
        content: editableText ? bytes.toString("utf8") : null,
        editableText,
        canEdit: access.assistant.editable,
    };
}
export async function materialHistory(access, path) {
    if (!access.assistant.editable)
        fail("Only authors can read material history", 403);
    materialPath(path);
    const record = await State.findById(access.assistant.id).lean();
    return {
        path,
        versions: (record?.history || [])
            .filter((entry) => entry.path === path)
            .reverse(),
    };
}
async function validateInstructionBudget(access, path, bytes) {
    if (!isInstruction(path) || bytes === null) return;
    const files = await listMediaFiles({
        storageTarget: access.storageTarget,
        throwOnError: true,
    });
    let total = bytes.length;
    for (const file of files) {
        const name = relative(file);
        if (name === path || !isInstruction(name)) continue;
        const source = await fetchPublicFileBytes(
            file.shortLivedUrl || file.url,
            { maxBytes: MATERIAL_TEXT_BYTES },
        );
        total += source.length;
    }
    // Reserve room for the runtime's file index and instruction headings.
    if (total > 180000)
        fail(
            "Combined assistant instructions must be at most 180 KB; move reference details into supporting files",
        );
}
export async function saveAssistantMaterial(
    access,
    {
        path,
        bytes = null,
        expectedRevision,
        summary = "Updated material",
        actorId = null,
    },
) {
    materialPath(path);
    if (!access.assistant.editable)
        fail("Only authors can edit materials", 403);
    if (
        typeof expectedRevision !== "string" ||
        !/^(missing|[a-f0-9]{64})$/.test(expectedRevision)
    )
        fail("Read the material first and supply its revision", 428);
    if (typeof summary !== "string" || summary.length > 1000)
        fail("Invalid change summary");
    if (bytes !== null) {
        if (!REFERENCE_EXTENSIONS.includes(extension(path)))
            fail("Unsupported material file type");
        if (bytes.length > MATERIAL_MAX_BYTES)
            fail("Materials must be at most 32 MB per file", 413);
        if (
            (path.endsWith("/SKILL.md") || path === "SKILL.md") &&
            bytes.length > 100000
        )
            fail("SKILL.md must be at most 100 KB", 413);
    }
    const token = randomUUID();
    try {
        await State.findOneAndUpdate(
            { _id: access.assistant.id, pending: null },
            {
                $set: {
                    pending: {
                        token,
                        path,
                        startedAt: new Date(),
                        expectedRevision,
                        desiredRevision: revision(bytes),
                    },
                },
                $setOnInsert: { history: [] },
            },
            { upsert: true, new: true },
        );
    } catch (error) {
        if (error.code === 11000)
            fail(
                "Another material save is in progress. Retry shortly; an interrupted save may need administrator recovery.",
                409,
            );
        throw error;
    }
    let uncertain = false;
    try {
        // Recheck permissions after acquiring the lock; never trust a cached tool receipt.
        await materialAccess(access.user, access.assistant.id, true);
        const previous = await bytesFor(access.storageTarget, path);
        if (revision(previous) !== expectedRevision)
            fail(
                "Material changed since it was read. Reload and merge your changes.",
                409,
            );
        await validateInstructionBudget(access, path, bytes);
        if (revision(bytes) === expectedRevision)
            return {
                success: true,
                path,
                revision: expectedRevision,
                unchanged: true,
            };
        await colleagueRequest("manage", {
            userId: access.user.contextId,
            action: "update",
            entityId: access.assistant.id,
            settings: JSON.stringify({ materialsEnabled: true }),
        });
        // Keep recoverable text outside the shared file context. Only current
        // authors can read this bounded history through the permissioned API.
        if (
            previous !== null &&
            previous.length <= MATERIAL_TEXT_BYTES &&
            TEXT_EXTENSIONS.has(extension(path))
        ) {
            await State.updateOne(
                { _id: access.assistant.id, "pending.token": token },
                {
                    $push: {
                        history: {
                            $each: [
                                {
                                    path,
                                    content: previous.toString("utf8"),
                                    revision: revision(previous),
                                    savedAt: new Date(),
                                    changedBy: String(access.user._id),
                                    actorId,
                                    summary,
                                },
                            ],
                            $slice: -10,
                        },
                    },
                },
            );
        }
        uncertain = true;
        if (bytes === null) {
            const result = await deleteMediaFile({
                storageTarget: access.storageTarget,
                blobPath: `applet-shared/${path}`,
            });
            if (!result || result.error || result.success === false)
                fail("Material deletion could not be verified", 503);
        } else {
            const parts = path.split("/");
            const result = await uploadBufferToMediaService(
                bytes,
                {
                    filename: parts.pop(),
                    mimeType: mime.lookup(path) || "application/octet-stream",
                },
                {
                    storageTarget: access.storageTarget,
                    subPath: parts.join("/") || null,
                },
            );
            if (result.error) fail("Material save could not be verified", 503);
        }
        const saved = await bytesFor(access.storageTarget, path);
        if (revision(saved) !== revision(bytes))
            fail("Material save could not be verified", 503);
        uncertain = false;
        return {
            success: true,
            path,
            revision: revision(saved),
            applies: "next_turn",
            summary,
        };
    } finally {
        // An uncertain remote write is never released by a timer: doing so can
        // let an old upload overwrite a newer save. See the recovery runbook.
        if (!uncertain)
            await State.updateOne(
                { _id: access.assistant.id, "pending.token": token },
                { $set: { pending: null } },
            );
    }
}
async function importBytes(source, user) {
    if (typeof source !== "string" || source.length > 8192)
        fail("Provide a scoped fileRef or HTTPS file URL");
    let url = source;
    if (source.startsWith("context-file:")) {
        let parsed;
        try {
            parsed = JSON.parse(
                Buffer.from(source.slice(13), "base64url").toString("utf8"),
            );
        } catch {
            fail("Invalid file reference");
        }
        if (
            !Array.isArray(parsed) ||
            parsed.length !== 2 ||
            parsed.some((value) => typeof value !== "string" || !value)
        )
            fail("Invalid file reference");
        const [contextId, blobPath] = parsed;
        materialPath(blobPath);
        const { storageTarget } = await resolveAuthorizedMediaRouting({
            user,
            action: "read",
            routingInput: { contextId, blobPath, fileScope: "all" },
        });
        const endpoint = new URL(process.env.CORTEX_MEDIA_API_URL);
        for (const [key, value] of Object.entries(
            buildMediaHelperFileParams({ storageTarget }),
        ))
            endpoint.searchParams.set(key, value);
        endpoint.searchParams.set("blobPath", blobPath);
        const response = await authorizedMediaFetch(endpoint.toString(), {
            signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) fail("Source file is unavailable", 404);
        url = (await response.json()).url;
    }
    return fetchPublicFileBytes(url, { maxBytes: MATERIAL_MAX_BYTES });
}
export async function executeAssistantMaterials({ user, entity, args }) {
    return withStoragePrincipal(user, async () => {
        const action = args.action;
        if (
            !["list", "read", "write", "import", "delete", "history"].includes(
                action,
            )
        )
            fail("Invalid materials action");
        const access = await materialAccess(
            user,
            args.assistantId || entity.id,
            !["list", "read"].includes(action),
        );
        if (action === "list") return listAssistantMaterials(access);
        if (action === "read") return readAssistantMaterial(access, args.path);
        if (action === "history") return materialHistory(access, args.path);
        let bytes = null;
        if (action === "write") {
            if (
                typeof args.content !== "string" ||
                Buffer.byteLength(args.content) > MATERIAL_TEXT_BYTES
            )
                fail("Text materials must be at most 200 KB", 413);
            if (!TEXT_EXTENSIONS.has(extension(materialPath(args.path))))
                fail("Use import for binary files");
            bytes = Buffer.from(args.content, "utf8");
        }
        if (action === "import") bytes = await importBytes(args.source, user);
        return saveAssistantMaterial(access, {
            path: args.path,
            bytes,
            expectedRevision: args.expectedRevision,
            summary: args.summary,
            actorId: entity.id,
        });
    });
}
