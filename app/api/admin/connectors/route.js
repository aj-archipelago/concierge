import { getCurrentUser } from "../../utils/auth";
import {
    connectorCatalog,
    saveConnectorSettings,
} from "../../utils/connector-configuration.mjs";
import { connectorError } from "../../utils/connector-store.mjs";
import { hasValidRequestOrigin } from "../../utils/requestOrigin";

export const dynamic = "force-dynamic";
const json = (body, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function adminUser() {
    const user = await getCurrentUser(false);
    if (!user?._id) throw connectorError("connector_unauthorized", 401);
    if (user.role !== "admin")
        throw connectorError("connector_admin_required", 403);
    return user;
}
const failure = (error) =>
    json(
        { error: error.code || "connector_settings_unavailable" },
        error.status || 503,
    );
export async function GET() {
    try {
        await adminUser();
        return json(await connectorCatalog({ admin: true }));
    } catch (error) {
        return failure(error);
    }
}
export async function PATCH(request) {
    try {
        const user = await adminUser();
        const origin = request.headers.get("origin");
        const validOrigin = process.env.NEXT_PUBLIC_APP_URL
            ? origin === new URL(process.env.NEXT_PUBLIC_APP_URL).origin
            : hasValidRequestOrigin(request);
        if (!origin || !validOrigin)
            throw connectorError("connector_same_origin_required", 403);
        const raw = await request.text();
        if (raw.length > 65536)
            throw connectorError("connector_invalid_settings", 413);
        let body;
        try {
            body = JSON.parse(raw);
        } catch {
            throw connectorError("connector_invalid_settings");
        }
        if (!body || typeof body !== "object")
            throw connectorError("connector_invalid_settings");
        return json(await saveConnectorSettings(user, body));
    } catch (error) {
        return failure(error);
    }
}
