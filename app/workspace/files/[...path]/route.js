import { serveWorkspaceFile } from "../../../api/workspace/file/utils";

import { htmlPreviewHeaders } from "../../../api/utils/html-preview";

export async function GET(request, { params }) {
    params = await params;
    const path = Array.isArray(params?.path) ? params.path.join("/") : "";
    const response = await serveWorkspaceFile(`/workspace/files/${path}`);
    if (
        response.ok &&
        /\.html?$/i.test(path) &&
        new URL(request.url).searchParams.get("preview") === "1"
    ) {
        return new Response(response.body, { headers: htmlPreviewHeaders() });
    }
    return response;
}
