import Workspace from "../models/workspace.js";
import Applet from "../models/applet.js";
import { validateAppletAccess } from "../applet/access.js";
import { resolveShareAccess } from "./shareAccess.js";
import {
    buildMediaHelperFileParams,
    resolveStorageTarget,
} from "../../../src/utils/storageTargets.js";

const fail = () => {
    throw Object.assign(
        new Error("Not authorized to access files in this context"),
        { status: 403 },
    );
};
const readAction = (action) => action === "read" || action === "list";
const id = (value) =>
    value == null || value === ""
        ? null
        : typeof value === "string" && /^[A-Za-z0-9:_-]{1,160}$/.test(value)
          ? value
          : fail();

export async function resolveAuthorizedMediaRouting({
    user,
    routingInput = {},
    action = "read",
} = {}) {
    if (!user?._id || !user.contextId)
        throw Object.assign(new Error("Authentication required"), {
            status: 401,
        });
    const requestedUserId = id(
        routingInput.userId || routingInput.userContextId,
    );
    if (requestedUserId && requestedUserId !== user.contextId) fail();
    let contextId = id(routingInput.contextId);
    let workspaceId = id(routingInput.workspaceId);
    let appletId = id(routingInput.appletId);
    let fileScope = routingInput.fileScope || null;
    const chatId = id(routingInput.chatId);
    if (
        contextId &&
        contextId !== user.contextId &&
        !workspaceId &&
        !appletId &&
        !requestedUserId &&
        !chatId &&
        (!fileScope || fileScope === "all")
    ) {
        // URL renewal may carry only the canonical context and blob path.
        // Recover its scope before applying the same ownership/share checks.
        const appletContext = contextId.match(
            /^applet-(shared|user):([a-fA-F0-9]{24})(?::(.+))?$/,
        );
        if (appletContext) {
            fileScope = `applet-${appletContext[1]}`;
            appletId = appletContext[2];
        } else {
            workspaceId = contextId;
            fileScope = "workspace-shared-legacy";
        }
    }
    if (
        ![
            null,
            "all",
            "global",
            "media",
            "chat",
            "applet-user",
            "applet-shared",
            "applets",
            "workspace-user-legacy",
            "workspace-shared-legacy",
            "profile",
            "articles",
            "skills",
            "automations",
        ].includes(fileScope)
    )
        fail();
    if (fileScope === "workspace-shared-legacy") {
        if (!workspaceId || (contextId && contextId !== workspaceId)) fail();
        if (workspaceId === "style-guide-check") {
            if (!readAction(action) && user.role !== "admin") fail();
            contextId = workspaceId;
        } else {
            let workspace = await Workspace.findOne({
                _id: workspaceId,
                owner: user._id,
            })
                .select("_id")
                .catch(() => null);
            if (!workspace && readAction(action)) {
                workspace = await Workspace.findOne({ _id: workspaceId })
                    .select("_id owner")
                    .lean()
                    .catch(() => null);
                if (workspace) {
                    const access = await resolveShareAccess({
                        entityType: "workspace",
                        entityId: workspaceId,
                        userId: user._id,
                        ownerId: workspace.owner,
                    });
                    if (!access.canAccess) fail();
                }
            }
            if (!workspace) fail();
            contextId = workspaceId;
        }
    } else if (fileScope === "applet-shared" || fileScope === "applet-user") {
        appletId ||= workspaceId;
        if (!appletId || !/^[a-fA-F0-9]{24}$/.test(appletId)) fail();
        const expectedContext =
            fileScope === "applet-shared"
                ? `applet-shared:${appletId}`
                : `applet-user:${appletId}:${user.contextId}`;
        if (
            contextId &&
            contextId !== expectedContext &&
            contextId !== user.contextId
        )
            fail();
        if (fileScope === "applet-shared") {
            const directApplet = await Applet.findById(appletId)
                .select("_id owner")
                .lean();
            const candidateApplets = directApplet
                ? [directApplet]
                : (await Applet.find?.({ agentContext: expectedContext })
                      ?.select?.("_id owner")
                      ?.lean?.()) || [];
            let authorized = false;
            if (candidateApplets.length > 0) {
                if (user.role === "admin") {
                    authorized = true;
                } else if (readAction(action)) {
                    for (const candidate of candidateApplets) {
                        const candidateId = String(candidate._id || appletId);
                        if (!(await validateAppletAccess(candidateId, user))) {
                            authorized = true;
                            break;
                        }
                    }
                } else {
                    for (const candidate of candidateApplets) {
                        const candidateId = String(candidate._id || appletId);
                        const access = await resolveShareAccess({
                            entityType: "applet",
                            entityId: candidateId,
                            userId: user._id,
                            ownerId: candidate.owner,
                        });
                        if (
                            access.isOwner ||
                            (access.canAccess && access.role === "editor")
                        ) {
                            authorized = true;
                            break;
                        }
                    }
                }
            }
            if (!authorized && !directApplet) {
                const { listColleagues } = await import("./colleagues.js");
                const attachedAssistant =
                    (
                        await listColleagues(user, {
                            materialsContext: expectedContext,
                            limit: 1,
                        })
                    )[0] || null;
                if (
                    attachedAssistant &&
                    (readAction(action) || attachedAssistant.editable)
                ) {
                    authorized = true;
                }
            }
            if (!authorized) fail();
        } else if (await validateAppletAccess(appletId, user)) fail();
        contextId = expectedContext;
    } else {
        if (contextId && contextId !== user.contextId) fail();
        contextId = user.contextId;
    }
    const storageTarget = resolveStorageTarget({
        contextId,
        workspaceId,
        appletId,
        chatId,
        fileScope,
        userId:
            fileScope === "workspace-shared-legacy" ||
            fileScope === "applet-shared"
                ? null
                : user.contextId,
    });
    return {
        storageTarget,
        routingParams: buildMediaHelperFileParams({ storageTarget }),
    };
}

export function grantTargetForRouting(routing, actions) {
    const scope = routing.fileScope || "global";
    let owner = routing.contextId || routing.userId;
    let prefix;
    if (scope === "workspace-shared-legacy") {
        owner = routing.workspaceId;
        prefix = "";
    } else if (scope === "applet-shared") {
        owner = `applet-shared:${routing.appletId || routing.workspaceId}`;
        prefix = "applet-shared/";
    } else if (scope === "applet-user") {
        owner = routing.userId;
        prefix = `applets/${routing.appletId || routing.workspaceId}/`;
    } else if (scope === "all") prefix = "";
    else if (scope === "chat")
        prefix = routing.chatId ? `chats/${routing.chatId}/` : "global/";
    else if (scope === "workspace-user-legacy")
        prefix = routing.workspaceId
            ? `applets/${routing.workspaceId}/`
            : "global/";
    else prefix = `${scope}/`;
    return { owner, prefix, actions };
}
