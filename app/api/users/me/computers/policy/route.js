import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../utils/auth";
import {
    normalizeCompanionPolicy,
    readCompanionPolicy,
    requireCompanionOrigin,
} from "../../../../utils/companion";
import {
    saveConnection,
    withConnectorConnection,
} from "../../../../utils/connector-store.mjs";
import { requireColleague } from "../../../../utils/colleagues.js";

export const dynamic = "force-dynamic";

const failure = (error) =>
    NextResponse.json(
        { error: "Companion assistant policy could not be updated" },
        { status: error.status || 503 },
    );

export async function GET() {
    try {
        const user = await getCurrentUser(false);
        if (!user?._id || ["anonymous", "nodb"].includes(user.userId)) {
            return NextResponse.json(
                { error: "Sign in to manage computer access" },
                { status: 401 },
            );
        }
        return NextResponse.json(
            { policy: await readCompanionPolicy(user) },
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return failure(error);
    }
}

export async function PATCH(request) {
    try {
        requireCompanionOrigin(request);
        const user = await getCurrentUser(false);
        const body = await request.json();
        const hasOwnToggle = typeof body.allowOwnAssistants === "boolean";
        const hasOtherToggle = typeof body.allowOtherAssistants === "boolean";
        const hasAssistantUpdate = typeof body.entityId === "string";
        if (!hasOwnToggle && !hasOtherToggle && !hasAssistantUpdate) {
            return NextResponse.json(
                { error: "Invalid policy update" },
                { status: 400 },
            );
        }
        if (hasAssistantUpdate) {
            if (!["allow", "deny", "default"].includes(body.access)) {
                return NextResponse.json(
                    { error: "Invalid assistant access value" },
                    { status: 400 },
                );
            }
            if (body.access !== "default")
                await requireColleague(user, body.entityId);
        }
        const policy = await withConnectorConnection(
            user,
            "companion",
            async (connection) => {
                const current = normalizeCompanionPolicy(connection.settings);
                const next = {
                    ...current,
                    approvedAssistants: { ...current.approvedAssistants },
                };
                if (hasOwnToggle)
                    next.allowOwnAssistants = body.allowOwnAssistants;
                if (hasOtherToggle)
                    next.allowOtherAssistants = body.allowOtherAssistants;
                if (hasAssistantUpdate) {
                    if (body.access === "default") {
                        delete next.approvedAssistants[body.entityId];
                    } else {
                        next.approvedAssistants[body.entityId] = body.access;
                    }
                }
                connection.settings = {
                    ...connection.settings,
                    ...next,
                };
                await saveConnection(connection);
                return normalizeCompanionPolicy(connection.settings);
            },
        );
        return NextResponse.json(
            { policy },
            { headers: { "Cache-Control": "no-store" } },
        );
    } catch (error) {
        return failure(error);
    }
}
