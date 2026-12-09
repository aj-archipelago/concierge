import App from "../../models/app";
import User from "../../models/user.mjs";
import { UserBootstrapError } from "../../utils/user-bootstrap.mjs";
import {
    CORE_SIDEBAR_NATIVE_APP_SLUGS,
    DEFAULT_NATIVE_APP_SLUGS,
    ensureBuiltInNativeApps,
} from "../../apps/native-apps";

export const SIDEBAR_APPS_SCHEMA_VERSION = 1;

function getUserAppId(entry) {
    const raw = entry?.appId;
    if (!raw) return null;
    if (typeof raw === "object" && raw?._id) return String(raw._id);
    return String(raw);
}

function userAppEntry(app, order, addedAt = new Date()) {
    return {
        appId: app._id,
        order,
        addedAt,
    };
}

function sortedUserApps(apps) {
    return [...apps].sort((a, b) => {
        const aOrder = typeof a.order === "number" ? a.order : 0;
        const bOrder = typeof b.order === "number" ? b.order : 0;
        return aOrder - bOrder;
    });
}

async function getDefaultNativeAppsBySlug() {
    // Sidebar navigation is user-managed; default installs are still removable
    // through Manage Apps.
    const apps = await ensureBuiltInNativeApps();
    return new Map(apps.map((app) => [app.slug, app]));
}

function buildDefaultUserApps(appBySlug) {
    return DEFAULT_NATIVE_APP_SLUGS.map((slug, index) => {
        const app = appBySlug.get(slug);
        return app ? userAppEntry(app, index) : null;
    }).filter(Boolean);
}

async function migrateExistingUserApps(user, appBySlug) {
    const currentApps = sortedUserApps(
        Array.isArray(user.apps) ? user.apps : [],
    );
    const currentAppIds = currentApps.map(getUserAppId).filter(Boolean);
    const existingApps = currentAppIds.length
        ? await App.find({
              _id: { $in: currentAppIds },
          })
              .select("_id slug type")
              .lean()
        : [];
    const slugByAppId = new Map(
        existingApps.map((app) => [String(app._id), app.slug]),
    );
    const installedSlugs = new Set(
        currentAppIds.map((id) => slugByAppId.get(id)).filter(Boolean),
    );

    const missingCoreApps = CORE_SIDEBAR_NATIVE_APP_SLUGS.filter(
        (slug) => !installedSlugs.has(slug),
    )
        .map((slug) => {
            const app = appBySlug.get(slug);
            return app ? userAppEntry(app, 0) : null;
        })
        .filter(Boolean);

    return [...missingCoreApps, ...currentApps].map((entry, index) => ({
        appId: entry.appId,
        order: index,
        addedAt: entry.addedAt || new Date(),
    }));
}

export async function reconcileUserApps(user) {
    const currentVersion = Number(user.sidebarAppsVersion || 0);

    if (currentVersion >= SIDEBAR_APPS_SCHEMA_VERSION) {
        return false;
    }

    try {
        let appBySlug;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            // Read the raw array: hydrated legacy entries may have defaults
            // that were never stored, so they cannot be used as a CAS guard.
            const snapshot = await User.findById(user._id)
                .select("apps sidebarAppsVersion")
                .lean();
            if (!snapshot) {
                throw new UserBootstrapError("User no longer exists");
            }
            if (
                Number(snapshot.sidebarAppsVersion || 0) >=
                SIDEBAR_APPS_SCHEMA_VERSION
            ) {
                user.apps = snapshot.apps || [];
                user.sidebarAppsVersion = snapshot.sidebarAppsVersion;
                return false;
            }

            appBySlug ||= await getDefaultNativeAppsBySlug();
            const apps =
                !Array.isArray(snapshot.apps) || snapshot.apps.length === 0
                    ? buildDefaultUserApps(appBySlug)
                    : await migrateExistingUserApps(snapshot, appBySlug);
            // Validate the fields being migrated, then use the native update
            // so Mongoose cannot add defaults to the raw comparison array.
            const migration = new User({ apps });
            await migration.validate(["apps"]);
            const nextApps = migration.apps.toObject();
            const migrated = await User.collection.updateOne(
                {
                    _id: user._id,
                    apps: Object.hasOwn(snapshot, "apps")
                        ? { $eq: snapshot.apps }
                        : { $exists: false },
                    sidebarAppsVersion: Object.hasOwn(
                        snapshot,
                        "sidebarAppsVersion",
                    )
                        ? { $eq: snapshot.sidebarAppsVersion }
                        : { $exists: false },
                },
                {
                    $set: {
                        apps: nextApps,
                        sidebarAppsVersion: SIDEBAR_APPS_SCHEMA_VERSION,
                        updatedAt: new Date(),
                    },
                },
            );
            if (!migrated.matchedCount) continue;

            user.apps = nextApps;
            user.sidebarAppsVersion = SIDEBAR_APPS_SCHEMA_VERSION;
            return true;
        }
        throw new UserBootstrapError(
            "Sidebar changed concurrently during initialization",
        );
    } catch (cause) {
        if (cause instanceof UserBootstrapError) throw cause;
        throw new UserBootstrapError("Sidebar initialization failed", {
            cause,
        });
    }
}
