import { recordRouteFailure } from "../utils/route-failure.mjs";
import Task from "../models/task.mjs";
import { requireColleague, validateTaskWatch } from "../utils/colleagues.js";
import { NextResponse } from "next/server";
import { getCurrentUser, handleError } from "../utils/auth";
import Automation from "../models/automation";
import {
    isValidRetainedRunLimit,
    retainedRunLimit,
} from "../../../src/utils/taskOutputRetention.js";
import {
    AUTOMATION_MD,
    calculateNextRunAt,
    automationEffectiveEnabled,
    normalizeAutomationSlug,
    normalizeSchedule,
    serializeAutomation,
    validateAutomationSlug,
    writeAutomationContent,
} from "./utils";

const DEFAULT_AUTOMATION_CONTENT = `# Automation

Describe what Concierge should do when this automation runs.

## Instructions

- Be specific about the output you want.
- Mention any supporting files the automation should use.
`;

export async function GET(request) {
    try {
        const user = await getCurrentUser();
        const automations = await Automation.find({ owner: user._id }).lean();
        automations.sort(
            (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0),
        );

        const ids = automations.map((a) => a.latestRunTaskId).filter(Boolean);
        const runs = automations.length
            ? await Task.find({
                  owner: user._id,
                  $or: [
                      { _id: { $in: ids } },
                      {
                          automationRefId: {
                              $in: automations.map((a) => a._id),
                          },
                          status: {
                              $in: ["pending", "in_progress", "waiting"],
                          },
                      },
                  ],
              })
                  .select("_id status automationRefId createdAt")
                  .sort({ createdAt: -1 })
                  .lean()
            : [];
        const statuses = new Map(
            runs.map((run) => [String(run._id), run.status]),
        );
        const active = new Map();
        for (const run of runs)
            if (
                run.automationRefId &&
                ["pending", "in_progress", "waiting"].includes(run.status) &&
                !active.has(String(run.automationRefId))
            )
                active.set(String(run.automationRefId), run.status);
        return NextResponse.json({
            automations: automations.map((a) => ({
                ...a,
                latestRunStatus:
                    active.get(String(a._id)) ||
                    statuses.get(String(a.latestRunTaskId)) ||
                    null,
            })),
        });
    } catch (error) {
        return recordRouteFailure(
            handleError(error),
            request,
            "/api/automations",
            error,
        );
    }
}

export async function POST(request) {
    try {
        const user = await getCurrentUser();
        const body = await request.json();
        if (
            body.outputInstructions !== undefined &&
            (typeof body.outputInstructions !== "string" ||
                body.outputInstructions.length > 8000)
        ) {
            return NextResponse.json(
                {
                    error: "Output instructions must be text of up to 8000 characters",
                },
                { status: 400 },
            );
        }
        if (
            body.retainedRuns !== undefined &&
            !isValidRetainedRunLimit(body.retainedRuns)
        ) {
            return NextResponse.json(
                { error: "Retained runs must be an integer from 0 to 1000" },
                { status: 400 },
            );
        }
        const name = String(body.name || "").trim();
        const slug = normalizeAutomationSlug(body.slug || name);
        const schedule = normalizeSchedule(body.schedule);
        const timezone = body.timezone || "UTC";
        const enabled = automationEffectiveEnabled(
            Boolean(body.enabled),
            schedule,
        );
        const producesHtml = Boolean(body.producesHtml);
        const description = String(body.description || "").trim();

        if (!name) {
            return NextResponse.json(
                { error: "Automation name is required" },
                { status: 400 },
            );
        }

        if (!validateAutomationSlug(slug)) {
            return NextResponse.json(
                {
                    error: "Slug must be lowercase alphanumeric with hyphens, max 64 characters",
                },
                { status: 400 },
            );
        }

        const entityId = body.entityId
            ? (
                  await requireColleague(user, body.entityId, {
                      watch: schedule?.frequency === "files",
                  })
              ).id
            : null;
        validateTaskWatch(schedule, entityId);
        if (
            enabled &&
            schedule.frequency === "once" &&
            !(Date.parse(schedule.runAt) > Date.now())
        )
            return NextResponse.json(
                { error: "Choose a future time for this task" },
                { status: 400 },
            );
        const path = `automations/${slug}`;
        const nextRunAt = enabled
            ? calculateNextRunAt(schedule, timezone)
            : null;

        const automation = await Automation.create({
            owner: user._id,
            entityId,
            slug,
            name,
            description,
            enabled,
            schedule,
            timezone,
            path,
            inputs: body.inputs || null,
            outputInstructions: body.outputInstructions || "",
            producesHtml,
            retainedRuns: retainedRunLimit(body.retainedRuns),
            pinnedToSidebar: false,
            nextRunAt,
        });

        const content =
            typeof body.content === "string"
                ? body.content
                : DEFAULT_AUTOMATION_CONTENT;
        const uploadResult = await writeAutomationContent(
            user.contextId,
            slug,
            content,
        );

        if (uploadResult.error) {
            await Automation.deleteOne({ _id: automation._id }).catch(() => {});
            return NextResponse.json(
                { error: `Failed to save ${AUTOMATION_MD}` },
                { status: 500 },
            );
        }

        return NextResponse.json(serializeAutomation(automation, { content }), {
            status: 201,
        });
    } catch (error) {
        return handleError(error);
    }
}

export const dynamic = "force-dynamic";
