import { resolveShareAccess } from "./shareAccess";

export function buildAppletViewMeta(ownerId, currentUser) {
    if (!currentUser?._id || ownerId == null) {
        return null;
    }

    const isOwner = String(ownerId) === String(currentUser._id);
    return {
        isOwner,
        canAdminCopy: currentUser.role === "admin" && !isOwner,
    };
}

export async function readAppletViewMeta(applet, currentUser) {
    const meta = buildAppletViewMeta(applet?.owner, currentUser);
    if (!meta) return null;
    const access = await resolveShareAccess({
        entityType: "applet",
        entityId: applet._id,
        userId: currentUser._id,
        ownerId: applet.owner,
    });
    return {
        ...meta,
        canEdit: access.isOwner === true || access.role === "editor",
    };
}
