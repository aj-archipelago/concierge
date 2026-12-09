import { publicUser } from "../../utils/public-user.js";
import { getCurrentUser } from "../../utils/auth";
import { getCurrentUserForClient } from "../../utils/current-user-for-client";
import User from "../../models/user.mjs";
import { UserBootstrapError } from "../../utils/user-bootstrap.mjs";
import { SIDEBAR_APPS_SCHEMA_VERSION } from "./sidebar-apps";

function bootstrapUnavailable(error) {
    console.warn("User bootstrap unavailable", {
        reason: error.message,
        cause: error.cause?.name,
    });
    return Response.json(
        { error: "Workspace initialization is temporarily unavailable" },
        { status: 503, headers: { "Retry-After": "1" } },
    );
}

export async function GET() {
    try {
        return Response.json(await getCurrentUserForClient());
    } catch (error) {
        if (!(error instanceof UserBootstrapError)) throw error;
        return bootstrapUnavailable(error);
    }
}

export async function PUT(request) {
    try {
        let user = await getCurrentUser(false);
        if (!user?._id) {
            throw new UserBootstrapError("User database is unavailable");
        }
        const data = await request.json();
        const updates = {};

        if (
            data.tasksWelcomeDismissed === true &&
            !user.tasksWelcomeDismissedAt
        )
            updates.tasksWelcomeDismissedAt = new Date();

        // Update user fields
        if (Array.isArray(data.apps)) {
            updates.apps = data.apps;
            updates.sidebarAppsVersion = SIDEBAR_APPS_SCHEMA_VERSION;
        }
        if (Object.keys(updates).length) {
            user = await User.findByIdAndUpdate(
                user._id,
                { $set: updates },
                { new: true, runValidators: true },
            );
        }

        if (!user) throw new UserBootstrapError("User no longer exists");

        // Populate app details for response
        await user.populate("apps.appId");

        const userJson = publicUser(user);
        return Response.json(userJson);
    } catch (error) {
        if (error instanceof UserBootstrapError)
            return bootstrapUnavailable(error);
        if (error.name === "ValidationError" || error.name === "CastError") {
            return Response.json(
                { error: "Invalid sidebar apps" },
                { status: 400 },
            );
        }
        console.error("Error updating user:", error);
        return Response.json(
            { error: "Failed to update user" },
            { status: 500 },
        );
    }
}

// don't want nextjs to cache this endpoint
export const dynamic = "force-dynamic";
