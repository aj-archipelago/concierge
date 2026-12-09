import { getCurrentUser } from "../../../utils/auth";
import { completeGoogleAuthorization } from "../../../utils/google-drive-oauth.mjs";
import { requireConnectorUser } from "../../../utils/connector-store.mjs";
import { googleConnectorErrorResponse } from "../../../utils/google-drive-http.mjs";

export const dynamic = "force-dynamic";
export async function POST(request) {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        return Response.json(
            await completeGoogleAuthorization(user, await request.json()),
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}
