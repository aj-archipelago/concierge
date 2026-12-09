import { getCurrentUser } from "../utils/auth";
import { requireConnectorUser } from "../utils/connector-store.mjs";
import { connectorCatalog } from "../utils/connector-configuration.mjs";

export const dynamic = "force-dynamic";
export async function GET() {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        return Response.json(
            {
                ...(await connectorCatalog()),
                canAdminister: user.role === "admin",
            },
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return Response.json(
            { error: error.code || "connector_settings_unavailable" },
            {
                status: error.status || 503,
                headers: { "Cache-Control": "no-store" },
            },
        );
    }
}
