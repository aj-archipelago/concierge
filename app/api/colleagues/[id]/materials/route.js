import { getCurrentUser } from "../../../utils/auth";
import { parseStreamingMultipart } from "../../../utils/upload-utils";
import { FILE_VALIDATION_CONFIG } from "../../../utils/fileValidation";
import {
    materialAccess,
    materialPath,
    listAssistantMaterials,
    readAssistantMaterial,
    saveAssistantMaterial,
    materialHistory,
    executeAssistantMaterials,
    REFERENCE_EXTENSIONS,
    MATERIAL_MAX_BYTES,
} from "../../../utils/assistant-materials.mjs";
import { withStoragePrincipal } from "../../../utils/storage-grants.mjs";

const MATERIAL_VALIDATION = {
    MAX_FILE_SIZE: MATERIAL_MAX_BYTES,
    ALLOWED_EXTENSIONS: REFERENCE_EXTENSIONS,
    BLOCKED_EXTENSIONS: FILE_VALIDATION_CONFIG.BLOCKED_EXTENSIONS.filter(
        (extension) => !REFERENCE_EXTENSIONS.includes(extension),
    ),
};
const failure = (error) =>
    Response.json({ error: error.message }, { status: error.status || 400 });
async function run(params, edit, operation) {
    try {
        const user = await getCurrentUser();
        if (!user)
            return Response.json({ error: "Unauthorized" }, { status: 401 });
        const { id } = await params;
        return await withStoragePrincipal(user, async () => {
            const access = await materialAccess(user, id, edit);
            return Response.json(await operation(access), {
                headers: { "Cache-Control": "no-store" },
            });
        });
    } catch (error) {
        return failure(error);
    }
}
export async function GET(request, { params }) {
    return run(params, false, async (access) => {
        const query = new URL(request.url).searchParams;
        if (query.has("path"))
            return query.get("history") === "true"
                ? materialHistory(access, query.get("path"))
                : readAssistantMaterial(access, query.get("path"));
        return listAssistantMaterials(access);
    });
}
export async function POST(request, { params }) {
    return run(params, true, async (access) => {
        const path = materialPath(
            new URL(request.url).searchParams.get("path"),
        );
        const parsed = await parseStreamingMultipart(request, access.user, {
            validationConfig: MATERIAL_VALIDATION,
        });
        if (parsed.error) {
            const data = await parsed.error.json();
            throw Object.assign(new Error(data.error || "Invalid material"), {
                status: parsed.error.status,
            });
        }
        return saveAssistantMaterial(access, {
            path,
            bytes: parsed.data.fileBuffer,
            expectedRevision: request.headers.get("If-Match"),
            summary: "Uploaded from Skills and materials",
        });
    });
}
export async function PUT(request, { params }) {
    return run(params, true, async (access) => {
        const body = await request.json();
        return executeAssistantMaterials({
            user: access.user,
            entity: access.assistant,
            args: {
                action: "write",
                path: body.path,
                content: body.content,
                expectedRevision: body.expectedRevision,
                summary: "Edited in Skills and materials",
            },
        });
    });
}
export async function DELETE(request, { params }) {
    return run(params, true, (access) =>
        saveAssistantMaterial(access, {
            path: new URL(request.url).searchParams.get("path"),
            expectedRevision: request.headers.get("If-Match"),
            summary: "Deleted from Skills and materials",
        }),
    );
}
