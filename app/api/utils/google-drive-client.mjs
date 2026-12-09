import { connectorError } from "./connector-store.mjs";

export const GOOGLE_DOC_MIME = "application/vnd.google-apps.document";
export const GOOGLE_FOLDER_MIME = "application/vnd.google-apps.folder";
const FILE_FIELDS =
    "id,name,mimeType,webViewLink,modifiedTime,version,parents,size,md5Checksum,isAppAuthorized,capabilities(canEdit,canShare,canComment),driveId,resourceKey";
const API_ORIGINS = {
    drive: "https://www.googleapis.com/drive/v3/",
    docs: "https://docs.googleapis.com/v1/",
    upload: "https://www.googleapis.com/upload/drive/v3/",
};

export function googleFileId(value) {
    if (typeof value !== "string") throw connectorError("google_invalid_file");
    let id = value;
    if (value.startsWith("https://")) {
        const url = new URL(value);
        if (!["docs.google.com", "drive.google.com"].includes(url.hostname))
            throw connectorError("google_invalid_file");
        id =
            url.pathname.match(/\/(?:d|folders)\/([\w-]+)/)?.[1] ||
            url.searchParams.get("id");
    }
    if (!/^[\w-]{5,256}$/.test(id || ""))
        throw connectorError("google_invalid_file");
    return id;
}

export function fileReceipt(file) {
    return {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        url:
            file.mimeType === GOOGLE_FOLDER_MIME
                ? `https://drive.google.com/drive/folders/${file.id}`
                : file.mimeType === GOOGLE_DOC_MIME
                  ? `https://docs.google.com/document/d/${file.id}/edit`
                  : `https://drive.google.com/file/d/${file.id}/view`,
        modifiedTime: file.modifiedTime,
        version: file.version,
        canEdit: Boolean(file.capabilities?.canEdit),
        canShare: Boolean(file.capabilities?.canShare),
    };
}

async function boundedBody(response, maxBytes = 8 * 1024 * 1024) {
    if (Number(response.headers.get("content-length")) > maxBytes)
        throw connectorError("google_file_too_large", 413);
    const reader = response.body?.getReader();
    if (!reader) return Buffer.from(await response.arrayBuffer());
    const chunks = [];
    let size = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel();
            throw connectorError("google_file_too_large", 413);
        }
        chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
}

export function createGoogleDriveClient(accessToken, { onUnauthorized } = {}) {
    const deadline = Date.now() + 60000;
    async function request(
        service,
        path,
        {
            method = "GET",
            query = {},
            body,
            binary = false,
            resourceKey,
            fileId,
            rawBody,
            contentType = "application/json",
            uploadLength,
            uploadMimeType,
            headersOnly = false,
        } = {},
    ) {
        if (!API_ORIGINS[service] || !/^[\w/:%-]+$/.test(path))
            throw connectorError("google_invalid_request");
        const url = new URL(path, API_ORIGINS[service]);
        for (const [key, value] of Object.entries(query))
            if (value !== undefined) url.searchParams.set(key, String(value));
        let response;
        try {
            response = await fetch(url.toString(), {
                method,
                redirect: "error",
                cache: "no-store",
                signal: AbortSignal.timeout(
                    Math.max(1, Math.min(15000, deadline - Date.now())),
                ),
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": contentType,
                    ...(uploadMimeType
                        ? {
                              "X-Upload-Content-Type": uploadMimeType,
                              "X-Upload-Content-Length": String(uploadLength),
                          }
                        : {}),
                    ...(resourceKey && /^[\w-]+$/.test(resourceKey)
                        ? {
                              "X-Goog-Drive-Resource-Keys": `${fileId}/${resourceKey}`,
                          }
                        : {}),
                },
                ...(rawBody !== undefined
                    ? { body: rawBody }
                    : body
                      ? { body: JSON.stringify(body) }
                      : {}),
            });
        } catch {
            throw connectorError("google_request_uncertain", 503);
        }
        if (!response.ok) {
            // Return stable, localized errors; provider errors can echo user
            // content, query text and request details.
            await response.body?.cancel?.();
            if (response.status === 401) {
                await onUnauthorized?.();
                throw connectorError("google_reconnect_required", 401);
            }
            if (response.status === 403 || response.status === 404)
                throw connectorError(
                    "google_file_access_denied",
                    response.status,
                );
            if (response.status === 429)
                throw connectorError("google_rate_limited", 429);
            if (response.status >= 500)
                throw connectorError("google_request_uncertain", 503);
            throw connectorError("google_request_rejected", response.status);
        }
        if (headersOnly) {
            await response.body?.cancel?.();
            return response.headers;
        }
        if (response.status === 204) return {};
        const bytes = await boundedBody(response);
        return binary ? bytes : JSON.parse(bytes.toString("utf8"));
    }
    const file = (id) =>
        request("drive", `files/${googleFileId(id)}`, {
            query: { fields: FILE_FIELDS, supportsAllDrives: true },
        });
    async function upload(metadata, bytes) {
        const headers = await request("upload", "files", {
            method: "POST",
            query: {
                uploadType: "resumable",
                supportsAllDrives: true,
                fields: FILE_FIELDS,
            },
            body: metadata,
            uploadLength: bytes.length,
            uploadMimeType: metadata.mimeType,
            headersOnly: true,
        });
        let session;
        try {
            session = new URL(headers.get("location"));
        } catch {
            throw connectorError("google_request_uncertain", 503);
        }
        if (
            session.origin !== "https://www.googleapis.com" ||
            session.pathname !== "/upload/drive/v3/files" ||
            session.username ||
            session.password ||
            !session.searchParams.get("upload_id")
        )
            throw connectorError("google_request_uncertain", 503);
        return request("upload", "files", {
            method: "PUT",
            query: Object.fromEntries(session.searchParams),
            contentType: metadata.mimeType,
            rawBody: bytes,
        });
    }
    return { request, file, upload };
}

export function driveSearchQuery({ query = "", folderId }) {
    if (typeof query !== "string" || query.length > 300)
        throw connectorError("google_invalid_search");
    const quote = (value) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const clauses = ["trashed = false"];
    if (query.trim())
        clauses.push(
            `(name contains '${quote(query.trim())}' or fullText contains '${quote(query.trim())}')`,
        );
    if (folderId) clauses.push(`'${googleFileId(folderId)}' in parents`);
    return clauses.join(" and ");
}

export async function searchGoogleFiles(client, args, settings) {
    // Drive's query language has no file-id equality predicate. For selected
    // documents fetch only the selected IDs and filter their names locally.
    if (settings.mode !== "search") {
        const files = [];
        const selected = (settings.selectedFiles || []).slice(0, 100);
        for (let offset = 0; offset < selected.length; offset += 5) {
            const batch = await Promise.all(
                selected.slice(offset, offset + 5).map(async ({ id }) => {
                    try {
                        return await client.file(id);
                    } catch (error) {
                        if ([403, 404].includes(error.status)) return null;
                        throw error;
                    }
                }),
            );
            files.push(...batch.filter(Boolean));
        }
        const query = String(args.query || "").toLocaleLowerCase();
        return {
            files: files
                .filter(
                    (f) =>
                        (!query ||
                            f.name.toLocaleLowerCase().includes(query)) &&
                        (!args.folderId ||
                            f.parents?.includes(googleFileId(args.folderId))),
                )
                .map(fileReceipt),
            searchMode: "selected",
            nameSearchOnly: true,
        };
    }
    const result = await client.request("drive", "files", {
        query: {
            q: driveSearchQuery(args),
            pageSize: 25,
            pageToken: args.pageToken,
            fields: `nextPageToken,incompleteSearch,files(${FILE_FIELDS})`,
            orderBy: "modifiedTime desc",
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
        },
    });
    return {
        files: (result.files || []).map(fileReceipt),
        nextPageToken: result.nextPageToken,
        incompleteSearch: Boolean(result.incompleteSearch),
        searchMode: "search",
    };
}

export function assertSelectedFile(settings, fileId, { write = false } = {}) {
    if (
        (write || settings.mode !== "search") &&
        !(settings.selectedFiles || []).some((f) => f.id === fileId)
    )
        throw connectorError("google_select_file_first", 403);
}

function documentText(node) {
    if (!node || typeof node !== "object") return "";
    if (node.textRun) return node.textRun.content || "";
    return Object.values(node)
        .map((v) =>
            Array.isArray(v) ? v.map(documentText).join("") : documentText(v),
        )
        .join("");
}

export function projectGoogleDocument(document, args = {}) {
    const tabs = [];
    const walk = (items) => {
        for (const tab of items || []) {
            tabs.push(tab);
            walk(tab.childTabs);
        }
    };
    walk(document.tabs);
    let selected = (
        args.tabId
            ? tabs.filter((tab) => tab.tabProperties?.tabId === args.tabId)
            : tabs
    ).map(({ childTabs, ...tab }) => tab);
    if (args.tabId && !selected.length)
        throw connectorError("google_tab_not_found", 404);
    if (args.startIndex != null || args.endIndex != null) {
        if (!args.tabId) throw connectorError("google_tab_required");
        selected = selected.map((tab) => ({
            tabProperties: tab.tabProperties,
            documentTab: {
                ...tab.documentTab,
                body: {
                    ...tab.documentTab?.body,
                    content: (tab.documentTab?.body?.content || []).filter(
                        (item) =>
                            (args.startIndex == null ||
                                (item.endIndex || 0) > args.startIndex) &&
                            (args.endIndex == null ||
                                (item.startIndex || 0) < args.endIndex),
                    ),
                },
            },
        }));
    }
    const structure = { ...document, tabs: selected };
    const truncated = JSON.stringify(structure).length > 180000;
    return {
        documentId: document.documentId,
        title: document.title,
        revisionId: document.revisionId,
        tabs: tabs.map((tab) => tab.tabProperties),
        text: documentText(selected.length ? selected : document.body).slice(
            0,
            40000,
        ),
        ...(!truncated ? { document: structure } : {}),
        truncated,
        ...(truncated
            ? {
                  next: "Read a tabId and a smaller startIndex/endIndex range before editing. All indexes are UTF-16 offsets from the returned document structure.",
              }
            : {}),
    };
}
