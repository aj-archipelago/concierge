import { getCurrentUser } from "../../../utils/auth";
import { beginGoogleAuthorization } from "../../../utils/google-drive-oauth.mjs";
import { getTrustedMcpRedirectOrigin } from "../../../utils/mcpRedirectUri.js";
import {
    connectorError,
    requireConnectorUser,
} from "../../../utils/connector-store.mjs";
import { googleConnectorErrorResponse } from "../../../utils/google-drive-http.mjs";

export const dynamic = "force-dynamic";
export async function POST(request) {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        const { mode } = await request.json();
        const origin = getTrustedMcpRedirectOrigin(request);
        if (!origin) throw connectorError("google_invalid_callback");
        const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(
            /\/$/,
            "",
        );
        return Response.json(
            await beginGoogleAuthorization(
                user,
                `${origin}${basePath}/code/google-drive`,
                mode,
            ),
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}
