import { getCurrentUser } from "./auth";
import { publicUser } from "./public-user";
import { UserBootstrapError } from "./user-bootstrap.mjs";
import { reconcileUserApps } from "../users/me/sidebar-apps";

// Page hydration and /api/users/me must expose the same complete user record.
// Raw app IDs are enough for the picker to exclude installed apps, but the
// sidebar needs populated names and slugs to display them.
export async function getCurrentUserForClient() {
    const user = await getCurrentUser(false);
    if (!user?._id) {
        throw new UserBootstrapError("User database is unavailable");
    }

    await reconcileUserApps(user);
    await user.populate("apps.appId");
    return publicUser(user);
}
