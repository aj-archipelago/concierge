import { requireConnectorAvailable } from "../../utils/connector-configuration.mjs";
import { getCurrentUser } from "../../utils/auth";
import Connection from "../../models/connector-connection.mjs";
import Activity from "../../models/connector-activity.mjs";
import {
    connectionId,
    connectorError,
    requireConnectorUser,
    saveConnection,
    withConnectorConnection,
} from "../../utils/connector-store.mjs";
import {
    disconnectGoogle,
    googleAccessToken,
    markGoogleReconnect,
    publicGoogleConnection,
} from "../../utils/google-drive-oauth.mjs";
import {
    createGoogleDriveClient,
    googleFileId,
} from "../../utils/google-drive-client.mjs";
import { requireColleague } from "../../utils/colleagues.js";
import { googleConnectorErrorResponse } from "../../utils/google-drive-http.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (value) =>
    Response.json(value, { headers: { "Cache-Control": "no-store" } });

export async function GET() {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        const connection = await Connection.findById(
            connectionId(user._id, "google"),
        );
        const activity = await Activity.find({
            userId: String(user._id),
            provider: "google",
        })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean();
        return json({
            ...(await publicGoogleConnection(connection)),
            activity: activity.map(
                ({ operation, status, details, createdAt, entityId }) => ({
                    operation,
                    status,
                    details,
                    createdAt,
                    entityId,
                }),
            ),
        });
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}

export async function PATCH(request) {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        const body = await request.json();
        if (!["access", "select", "remove"].includes(body.action))
            throw connectorError("google_invalid_request");
        if (body.action === "access") {
            if (
                ![
                    "none",
                    "read",
                    "edit",
                    "share",
                    ...(body.entityId ? ["default"] : []),
                ].includes(body.access)
            )
                throw connectorError("google_invalid_request");
            if (body.entityId) await requireColleague(user, body.entityId);
        }
        return await withConnectorConnection(
            user,
            "google",
            async (connection) => {
                connection.settings = { ...connection.settings };
                if (body.action === "access") {
                    if (body.entityId) {
                        connection.settings.assistants = {
                            ...connection.settings.assistants,
                            [body.entityId]: body.access,
                        };
                        if (body.access === "default")
                            delete connection.settings.assistants[
                                body.entityId
                            ];
                    } else connection.settings.defaultAccess = body.access;
                } else if (body.action === "remove") {
                    const id = googleFileId(body.fileId);
                    connection.settings.selectedFiles = (
                        connection.settings.selectedFiles || []
                    ).filter((f) => f.id !== id);
                } else {
                    if (
                        !Array.isArray(body.fileIds) ||
                        body.fileIds.length < 1 ||
                        body.fileIds.length > 100
                    )
                        throw connectorError("google_invalid_request");
                    const ids = [...new Set(body.fileIds.map(googleFileId))];
                    const client = createGoogleDriveClient(
                        await googleAccessToken(connection),
                        {
                            onUnauthorized: () =>
                                markGoogleReconnect(connection),
                        },
                    );
                    const selected = [
                        ...(connection.settings.selectedFiles || []),
                    ];
                    for (let i = 0; i < ids.length; i += 5) {
                        const files = await Promise.all(
                            ids.slice(i, i + 5).map((id) => client.file(id)),
                        );
                        for (const file of files) {
                            if (!file.isAppAuthorized)
                                throw connectorError(
                                    "google_select_in_picker",
                                    403,
                                );
                            const value = {
                                id: file.id,
                                name: file.name,
                                mimeType: file.mimeType,
                            };
                            const index = selected.findIndex(
                                (f) => f.id === file.id,
                            );
                            if (index === -1) selected.push(value);
                            else selected[index] = value;
                        }
                    }
                    if (selected.length > 100)
                        throw connectorError("google_selection_limit");
                    connection.settings.selectedFiles = selected;
                }
                await saveConnection(connection);
                return json(await publicGoogleConnection(connection));
            },
        );
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}

export async function POST() {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        const config = await requireConnectorAvailable("google");
        if (!config.values.pickerApiKey || !config.values.projectNumber)
            throw connectorError("google_picker_not_configured", 503);
        // Google Picker requires an access token in its browser SDK. This is
        // the sole token-bearing browser response; never send refresh tokens.
        return await withConnectorConnection(
            user,
            "google",
            async (connection) =>
                json({
                    accessToken: await googleAccessToken(connection),
                    appId: config.values.projectNumber,
                    developerKey: config.values.pickerApiKey,
                }),
        );
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}

export async function DELETE() {
    try {
        const user = await getCurrentUser(false);
        requireConnectorUser(user);
        return json(await disconnectGoogle(user));
    } catch (error) {
        return googleConnectorErrorResponse(error);
    }
}
