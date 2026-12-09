import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser, handleError } from "../../../../../utils/auth";
import Task from "../../../../../models/task.mjs";
import User from "../../../../../models/user.mjs";
import {
    applyAutomationHtmlTheme,
    AUTOMATION_TASK_TYPE,
    findAutomationForViewer,
    parseAutomationTaskOutput,
    resolveAutomationRunHtml,
    sanitizeGeneratedHtml,
    scheduleAutomationRefIdBackfill,
} from "../../../../utils";
import { readBlobContent } from "../../../../../utils/media-service-utils";
import { createAutomationStorageTarget } from "../../../../../../../src/utils/storageTargets";

export async function GET(request, { params }) {
    params = await params;
    try {
        const user = await getCurrentUser();
        const found = await findAutomationForViewer(params.id, user._id);

        if (!found) {
            return NextResponse.json(
                { error: "Automation not found" },
                { status: 404 },
            );
        }

        const { automation, isOwner } = found;
        const ownerId = automation.owner;

        let ownerContextId = user.contextId;
        if (!isOwner) {
            const owner = await User.findById(ownerId)
                .select("contextId")
                .lean();
            ownerContextId = owner?.contextId || null;
        }

        let task = null;
        if (params.taskId === "latest" && !automation.latestRunTaskId) {
            let candidates = await Task.find({
                owner: ownerId,
                type: { $in: [AUTOMATION_TASK_TYPE, "published-task-run"] },
                automationRefId: automation._id,
            });
            if (!candidates.length) {
                const recent = await Task.find({
                    owner: ownerId,
                    type: { $in: [AUTOMATION_TASK_TYPE, "published-task-run"] },
                })
                    .sort({ createdAt: -1 })
                    .limit(150)
                    .lean();
                scheduleAutomationRefIdBackfill(recent);
                const idStr = String(automation._id);
                candidates = recent.filter(
                    (t) =>
                        String(
                            t.automationRefId ||
                                t.automation?.automationId ||
                                "",
                        ) === idStr,
                );
            }
            candidates.sort(
                (a, b) =>
                    new Date(b.createdAt || 0) - new Date(a.createdAt || 0),
            );
            task = candidates.find((candidate) => {
                if (candidate?.automation?.htmlOutputPath) return true;
                return Boolean(parseAutomationTaskOutput(candidate).html);
            });
        } else {
            const taskId =
                params.taskId === "latest"
                    ? automation.latestRunTaskId
                    : params.taskId;

            if (!taskId) {
                return NextResponse.json(
                    { error: "No HTML run is available yet" },
                    { status: 404 },
                );
            }

            task = await Task.findOne({
                _id: taskId,
                owner: ownerId,
                automationRefId: automation._id,
            });
            if (!task) {
                const loose = await Task.findOne({
                    _id: taskId,
                    owner: ownerId,
                });
                if (
                    loose &&
                    String(
                        loose.automationRefId ||
                            loose.automation?.automationId ||
                            "",
                    ) === String(automation._id)
                ) {
                    task = loose;
                    scheduleAutomationRefIdBackfill([loose]);
                }
            }
        }

        const variant =
            new URL(request.url).searchParams.get("variant") === "widget"
                ? "widget"
                : "full";

        if (task?.outputExpiredAt) {
            return NextResponse.json(
                {
                    error: "Output expired under this task's retention policy",
                    code: "OUTPUT_EXPIRED",
                },
                { status: 410 },
            );
        }
        const storageTarget = createAutomationStorageTarget(ownerContextId);
        async function loadResolvedHtml(resolved) {
            if (resolved.blobPath) {
                const fromBlob = await readBlobContent(
                    resolved.blobPath,
                    storageTarget,
                );
                if (fromBlob) return fromBlob;
            }
            return resolved.html ? sanitizeGeneratedHtml(resolved.html) : "";
        }

        let html = await loadResolvedHtml(
            resolveAutomationRunHtml(task, { variant }),
        );
        if (!html && variant === "widget") {
            html = await loadResolvedHtml(
                resolveAutomationRunHtml(task, { variant: "full" }),
            );
        }

        if (!html) {
            return NextResponse.json(
                { error: "HTML output not found" },
                { status: 404 },
            );
        }
        const theme =
            (await cookies()).get("theme")?.value === "dark" ? "dark" : "light";
        const themedHtml = applyAutomationHtmlTheme(html, theme);

        return new NextResponse(themedHtml, {
            headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Content-Security-Policy":
                    "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src data: https:;",
                "X-Content-Type-Options": "nosniff",
            },
        });
    } catch (error) {
        return handleError(error);
    }
}

export const dynamic = "force-dynamic";
