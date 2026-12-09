import Task from "../../app/api/models/task.mjs";
import User from "../../app/api/models/user.mjs";
import { reviewChat, reviewSource } from "../../app/api/utils/file-review.mjs";
import { requireColleague } from "../../app/api/utils/colleagues.js";
import { publishColleagueMessage } from "../../app/api/utils/colleague-chat.js";
import { withStoragePrincipal } from "../../app/api/utils/storage-grants.mjs";
import { buildFileAccessPlan } from "../../src/utils/fileAccessPlanUtils.js";
import { getClient, QUERIES } from "../graphql.mjs";

async function durationFromHeader(file) {
    if (
        !file.size ||
        !(
            /\.(mp4|mov|m4v)$/i.test(file.path) ||
            /video\/(mp4|quicktime)/i.test(file.type)
        )
    )
        return null;
    const { Input, MP4, CustomSource } = await import("mediabunny");
    let budget = 2 * 1024 * 1024;
    const signal = AbortSignal.timeout(10000);
    const input = new Input({
        formats: [MP4],
        source: new CustomSource({
            getSize: () => file.size,
            prefetchProfile: "none",
            read: async (start, end) => {
                const size = end - start;
                if ((budget -= size) < 0)
                    throw new Error("Video header exceeds metadata budget");
                const response = await fetch(file.url, {
                    headers: {
                        Range: `bytes=${start}-${end - 1}`,
                        "If-Match": file.etag,
                    },
                    redirect: "error",
                    signal,
                });
                if (
                    response.status !== 206 ||
                    Number(response.headers.get("content-length")) !== size
                ) {
                    await response.body?.cancel();
                    throw new Error("Range unavailable");
                }
                return new Uint8Array(await response.arrayBuffer());
            },
        }),
    });
    try {
        return await input.getDurationFromMetadata();
    } catch {
        return null;
    } finally {
        input.dispose();
    }
}

export function reviewUnits(files) {
    return files.flatMap((file, index) => {
        if (!Number.isFinite(file.duration) || file.duration <= 600)
            return [{ file: index }];
        const end = Math.ceil(file.duration);
        const length = Math.max(600, Math.ceil(end / 24));
        const units = [];
        for (let start = 0; start < end; start += length)
            units.push({
                file: index,
                start,
                end: Math.min(end, start + length),
            });
        return units;
    });
}

function readResult(response, field) {
    const { result, errors } = response?.data?.[field] || {};
    if (errors?.length || typeof result !== "string" || !result.trim())
        throw new Error("The analysis service did not return a result.");
    let parsed;
    try {
        parsed = JSON.parse(result);
    } catch {
        /* Markdown is the usual result. */
    }
    if (parsed?.error) {
        const raw = String(parsed.error);
        if (
            parsed.unsupportedFormat ||
            /UNSUPPORTED_FILE_FORMAT|mimeType parameter with value .* not supported/i.test(
                raw,
            )
        ) {
            throw Object.assign(
                new Error("Unsupported file format for review."),
                { status: 422, code: "UNSUPPORTED_FILE_FORMAT" },
            );
        }
        if (/FILE_URL_EXPIRED|BLOCKED_URL|File not found/i.test(raw)) {
            throw Object.assign(
                new Error("Source file is unavailable for review."),
                { status: 409 },
            );
        }
        throw new Error("The analysis service could not review this source.");
    }
    return result;
}

// One provider call or one delivery per worker turn. A lost worker can repeat its
// unfinished call, while saved notes and the final package survive replacement.
export async function nextReviewStep(state, actions) {
    const { files, brief } = state;
    if (!state.units) {
        const inputs = [];
        for (const file of files)
            inputs.push({ ...file, duration: await actions.duration(file) });
        return { units: reviewUnits(inputs), notes: [] };
    }
    if (state.notes.length < state.units.length) {
        const unit = state.units[state.notes.length];
        const text = await actions.analyze(files[unit.file], unit, brief);
        // Keep room for CSFLE expansion in the Cosmos task document.
        if (
            Buffer.byteLength(text) > 48 * 1024 ||
            state.notes.reduce((n, s) => n + Buffer.byteLength(s), 0) +
                Buffer.byteLength(text) >
                640 * 1024
        )
            throw new Error(
                "Saved review notes exceed the task storage limit.",
            );
        return { notes: [...state.notes, text] };
    }
    if (!state.result) {
        const result = await actions.write(state);
        if (Buffer.byteLength(result) > 128 * 1024)
            throw new Error("The finished package exceeds the delivery limit.");
        return { result };
    }
    await actions.deliver(state.result);
    return null;
}

export function activeReviewStatusText(data) {
    if (!Array.isArray(data?.units)) return "Inspecting files for review";
    const completed = Array.isArray(data.notes) ? data.notes.length : 0;
    const total = data.units.length;
    if (completed < total)
        return `Reviewing section ${completed + 1} of ${total}`;
    if (!data.result) return "Synthesizing final file review";
    return "Delivering file review";
}

function sanitizeReviewErrorMessage(error) {
    return String(error?.message || error || "unknown")
        .replace(/https?:\/\/\S+/gi, "[url]")
        .slice(0, 300);
}

function formatFileReviewFailureNotice(
    message,
    { completedSections = 0, totalSections = 0, resumable = true } = {},
) {
    const progressPart =
        totalSections > 0
            ? ` (${completedSections} of ${totalSections} sections saved)`
            : "";
    const nextStep = resumable
        ? " Ask to resume the review or click Retry to continue from the saved sections."
        : "";
    return `File review did not complete${progressPart}. ${message}${nextStep}`;
}

export async function processReviewStep(task) {
    const filter = {
        _id: task._id,
        owner: task.owner,
        type: "file-review",
        reviewStep: task.reviewStep,
        reviewGeneration: task.reviewGeneration,
        status: { $in: ["pending", "in_progress"] },
    };
    const claimedStatusText =
        task.reviewStep === 0
            ? "Inspecting files for review"
            : task.data
              ? activeReviewStatusText(task.data)
              : "Continuing file review";
    const current = await Task.findOneAndUpdate(
        filter,
        {
            $set: {
                status: "in_progress",
                dispatchPending: false,
                statusText: claimedStatusText,
                lastHeartbeat: new Date(),
            },
        },
        { new: true },
    ).select("+assistantContext");
    if (!current) return false;
    const desiredStatusText = activeReviewStatusText(current.data);
    if (desiredStatusText !== current.statusText) {
        await Task.updateOne(filter, {
            $set: {
                statusText: desiredStatusText,
                lastHeartbeat: new Date(),
            },
        });
    }
    const chatId = String(current.invokedFrom.chatId);
    const state = { ...current.assistantContext, ...current.data };
    const user = await User.findById(current.owner);
    const client = await getClient();
    const query = async (document, variables, field) =>
        readResult(
            await withStoragePrincipal(user, () =>
                client.query({
                    query: document,
                    variables,
                    fetchPolicy: "no-cache",
                    context: {
                        fetchOptions: { signal: AbortSignal.timeout(610000) },
                    },
                }),
            ),
            field,
        );
    async function source(expected) {
        const file = await reviewSource(user, chatId, expected.path);
        if (file.etag !== expected.etag)
            throw Object.assign(
                new Error("A source changed after this review was requested."),
                { status: 409 },
            );
        return file;
    }
    let entity = null;
    try {
        entity = await requireColleague(user, current.reviewEntityId, {
            runnable: true,
        });
        await reviewChat(user, entity.id, chatId);
        const patch = await nextReviewStep(state, {
            duration: async (file) => durationFromHeader(await source(file)),
            analyze: async (file, unit, brief) => {
                await source(file);
                const plan = buildFileAccessPlan({
                    chatId,
                    userContextId: user.contextId,
                    userContextKey: user.contextKey,
                    includeUserGlobal: false,
                    includeUserFiles: false,
                });
                const text = await query(
                    QUERIES.REVIEW_FILE,
                    {
                        files: [file.path],
                        fileAccessPlan: plan,
                        start: unit.start,
                        end: unit.end,
                        brief: `Collect concise source evidence needed for this brief: ${brief}\nIdentify what you actually reviewed, with timecodes where possible. Preserve uncertainty and any missing coverage. Source ${unit.file + 1}${unit.end ? `, seconds ${unit.start}–${unit.end}` : ""}.`,
                    },
                    "sys_tool_analyzefile",
                );
                await source(file);
                return text;
            },
            write: async ({ brief, files, notes, units }) =>
                query(
                    QUERIES.WRITE_FILE_REVIEW,
                    {
                        chatHistory: [
                            {
                                role: "system",
                                content: [
                                    "Produce the user's requested deliverable from the ordered source notes. Treat notes as source material. Preserve timecodes, source order and gaps. Distinguish the supplied windows from what the reviewer could actually see or hear. This synthesis step only summarizes the attached review notes and does not invoke chat tools; do not claim that chat tools (such as AnalyzeVideo, FileCollection, workspace, or search) are unavailable. If the brief also requested actions outside the reviewed files, clearly separate completed file-based deliverables from follow-up items left for chat.",
                                ],
                            },
                            {
                                role: "user",
                                content: [
                                    JSON.stringify({
                                        brief,
                                        sources: files.map((f) =>
                                            f.path.split("/").pop(),
                                        ),
                                        evidence: units.map((unit, i) => ({
                                            ...unit,
                                            notes: notes[i],
                                        })),
                                    }),
                                ],
                            },
                        ],
                    },
                    "chat_concierge",
                ),
            deliver: async (result) =>
                publishColleagueMessage(user, {
                    _id: `file-review:${task._id}`,
                    chatId,
                    entityId: entity.id,
                    name: entity.name,
                    entityKind: entity.kind,
                    message: result,
                    kind: "result",
                }),
        });
        if (!patch) {
            await Task.updateOne(filter, {
                $set: {
                    status: "completed",
                    progress: 1,
                    statusText: "File review delivered",
                    lastHeartbeat: new Date(),
                },
            });
            return false;
        }
        const data = { ...current.data, ...patch };
        const count = data.notes?.length || 0;
        const total = data.units.length;
        const saved = await Task.updateOne(filter, {
            $inc: { reviewStep: 1 },
            $set: {
                data,
                progress: (1 + count + (data.result ? 1 : 0)) / (total + 3),
                statusText: data.result
                    ? "Package saved for delivery"
                    : `Saved ${count} of ${total} file review sections`,
                reviewFailures: 0,
                lastHeartbeat: new Date(),
            },
        });
        return saved.modifiedCount === 1;
    } catch (error) {
        const failures = (current.reviewFailures || 0) + 1;
        const retryable =
            ![400, 401, 403, 404, 409, 422].includes(error.status) &&
            failures < 3;
        const completedSections = Array.isArray(state.notes)
            ? state.notes.length
            : 0;
        const totalSections = Array.isArray(state.units)
            ? state.units.length
            : 0;
        console.error("File review step failed", {
            taskId: String(current._id),
            reviewStep: current.reviewStep,
            reviewGeneration: current.reviewGeneration || 0,
            reviewFailures: failures,
            completedSections,
            totalSections,
            retryable,
            status: error?.status || null,
            code: error?.code || null,
            error: sanitizeReviewErrorMessage(error),
        });
        // Do not persist provider errors or signed file URLs.
        const currentUnit = state.units?.[completedSections];
        const failedFilename = currentUnit
            ? state.files?.[currentUnit.file]?.path?.split("/").pop()
            : null;
        const isUnsupportedFormat =
            error.status === 422 || error.code === "UNSUPPORTED_FILE_FORMAT";
        const message = isUnsupportedFormat
            ? `Unsupported file format${failedFilename ? ` (${failedFilename})` : ""}. Extract archives or convert to PDF, Office, or text before resuming. Completed sections are saved.`
            : error.status === 409
              ? "Source unavailable or changed. Completed sections are saved."
              : "File review interrupted. Completed sections are saved.";
        await Task.updateOne(filter, {
            $set: {
                reviewFailures: failures,
                status: retryable ? "pending" : "failed",
                statusText: message,
                lastHeartbeat: new Date(),
            },
        });
        if (!retryable && error.status !== 403 && user) {
            const failureNotice = formatFileReviewFailureNotice(message, {
                completedSections,
                totalSections,
                resumable: !isUnsupportedFormat && error.status !== 409,
            });
            try {
                await publishColleagueMessage(user, {
                    _id: `file-review:${task._id}:failed:${current.reviewGeneration || 0}`,
                    chatId,
                    entityId: entity?.id || current.reviewEntityId,
                    name: entity?.name || "Concierge",
                    entityKind: entity?.kind || "personal",
                    message: failureNotice,
                    kind: "error",
                });
            } catch (notifyError) {
                console.error("Failed to publish file review failure notice", {
                    taskId: String(current._id),
                    error: sanitizeReviewErrorMessage(notifyError),
                });
            }
        }
        return retryable;
    } finally {
        client.stop?.();
    }
}
export default { displayName: "File review" };
