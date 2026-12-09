import { findAssistantTaskConnections } from "../../app/api/models/assistant-task-connections.js";
import { issueAgentToolsToken } from "../../app/api/utils/agent-tool-capabilities.mjs";
import { requireColleague } from "../../app/api/utils/colleagues.js";
import { randomUUID } from "node:crypto";
import Automation from "../../app/api/models/automation.js";
import Task from "../../app/api/models/task.mjs";
import User from "../../app/api/models/user.mjs";
import { QUERIES, MUTATIONS } from "../graphql.mjs";
import { DEFAULT_CHAT_MODEL } from "../../src/utils/constants.js";
import {
    buildFileAccessPlan,
    buildRunContext,
} from "../../src/utils/fileAccessPlanUtils.js";
import {
    buildHtmlPreview,
    calculateNextRunAt,
    listAutomationSupportingFiles,
    buildAutomationHtmlOutputContract,
    parseAutomationResult,
    readAutomationContent,
    sanitizeGeneratedHtml,
    writeAutomationOutputFile,
} from "../../app/api/automations/utils.js";
import { buildMcpAgentConfigForUser } from "../../app/api/utils/mcp-agent-config.js";
import { checkMediaFile } from "../../app/api/utils/media-service-utils.js";
import { StreamAccumulator } from "../../app/api/utils/stream-accumulator.mjs";
import {
    createAutomationStorageTarget,
    resolveStorageTarget,
} from "../../src/utils/storageTargets.js";
import { BaseTask } from "./base-task.mjs";
import { assertNewAutomationCitations } from "../../app/api/utils/html-citation-review.js";
import {
    prepareAssistantTurn,
    parkAssistantTurn,
} from "../../app/api/utils/assistant-coordination.mjs";
import {
    taskOutputDirectory,
    buildHtmlPublishingFailure,
    resolveTaskHtmlOutput,
    readTaskOutputFile,
    TASK_HTML_OUTPUT_ERROR,
} from "../../app/api/utils/task-html-output.mjs";

const MAX_PREVIOUS_RUN_CHARS = 12000;
const FILE_LOOKUP_CONCURRENCY = 4;
// Leave room for encryption expansion and the rest of the Cosmos document.
const MAX_INLINE_AUTOMATION_DATA_BYTES = 256 * 1024;

function getExtension(filename = "") {
    const index = filename.lastIndexOf(".");
    return index >= 0 ? filename.slice(index).toLowerCase() : "";
}

function getFilenameFromPath(path = "") {
    return String(path || "")
        .split("/")
        .filter(Boolean)
        .pop();
}

function isImageAttachment(file = {}) {
    const mimeType = file.mimeType || file.contentType || "";
    if (mimeType.startsWith("image/")) {
        return true;
    }
    return [".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff"].includes(
        getExtension(file.filename || file.name || file.url || ""),
    );
}

export function normalizeAutomationFile(file, overrides = {}) {
    const blobPath = file.blobPath || file.name || overrides.blobPath || "";
    const filename =
        overrides.filename ||
        file.filename ||
        file.originalName ||
        getFilenameFromPath(blobPath) ||
        "file";

    return {
        ...file,
        ...overrides,
        blobPath,
        filename,
        originalName: file.originalName || filename,
        displayFilename:
            overrides.displayFilename || file.displayFilename || filename,
        mimeType:
            overrides.mimeType ||
            file.mimeType ||
            file.contentType ||
            file.type ||
            null,
    };
}

function formatFileList(files = []) {
    if (!files.length) {
        return "No supporting reference files were provided.";
    }

    return files
        .map((file) => {
            const details = [
                file.mimeType,
                Number.isFinite(file.size) ? `${file.size} bytes` : null,
            ].filter(Boolean);
            return `- ${file.displayFilename}${details.length ? ` (${details.join(", ")})` : ""}`;
        })
        .join("\n");
}

function truncateText(value, limit = MAX_PREVIOUS_RUN_CHARS) {
    const text = coerceAutomationResultText(value);
    if (!text) {
        return "";
    }
    return text.length > limit
        ? `${text.slice(0, limit)}\n\n[Truncated]`
        : text;
}

export async function prepareExistingAutomationFileReference(
    file,
    storageTarget,
) {
    // The folder listing already identifies a file in this user's storage. A
    // metadata miss must never download and re-upload the listed bytes.
    const listedUrl =
        file.converted?.shortLivedUrl ||
        file.converted?.url ||
        file.shortLivedUrl ||
        file.url;
    const resolved = listedUrl
        ? null
        : await checkMediaFile({
              blobPath: file.blobPath,
              hash: file.hash,
              fallbackToHash: false,
              ensureBackup: false,
              storageTarget,
          });
    const original = { ...file, ...resolved };
    const converted = { ...file.converted, ...resolved?.converted };
    const fileUrl =
        converted.shortLivedUrl ||
        converted.url ||
        original.shortLivedUrl ||
        original.url ||
        original.blobPath;
    const attachment = {
        type: isImageAttachment(file) ? "image_url" : "file",
        url: fileUrl,
        blobPath: converted.blobPath || original.blobPath,
        displayFilename: file.displayFilename,
        filename: file.filename,
        mimeType: converted.mimeType || original.mimeType || file.mimeType,
        hash: converted.hash || original.hash || file.hash,
        gcs: converted.gcs || original.gcs || original.gcsUrl || file.gcs,
        contextId: storageTarget.contextId,
        fileScope: storageTarget.fileScope,
        userId: storageTarget.userContextId,
    };
    if (file.automationFileRole) {
        attachment.automationFileRole = file.automationFileRole;
    }
    if (file.automationFileNote) {
        attachment.automationFileNote = file.automationFileNote;
    }

    if (attachment.type === "image_url") {
        attachment.image_url = { url: fileUrl };
    } else {
        attachment.file = fileUrl;
    }

    return JSON.stringify(attachment);
}

function coerceAutomationResultText(value) {
    if (value === undefined || value === null || value === "") {
        return "";
    }
    if (typeof value === "string") {
        return value;
    }
    if (typeof value === "object") {
        const content =
            value.result ||
            value.output ||
            value.payload ||
            value.content ||
            value.message ||
            value.choices?.[0]?.delta?.content ||
            "";
        if (content) {
            return coerceAutomationResultText(content);
        }
    }
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function buildAutomationToolInfo(accumulatedInfo, fallbackInfo) {
    const info =
        accumulatedInfo && Object.keys(accumulatedInfo).length > 0
            ? accumulatedInfo
            : fallbackInfo;

    if (!info || typeof info !== "object" || Object.keys(info).length === 0) {
        return null;
    }

    try {
        return JSON.stringify({
            ...info,
            citations: info.citations || [],
        });
    } catch {
        return null;
    }
}

async function findPreviousRun(automation, userId, currentTaskId) {
    if (!automation?._id || !userId) {
        return null;
    }

    const previousRun = await Task.findOne({
        owner: userId,
        automationRefId: automation._id,
        status: "completed",
        ...(currentTaskId ? { _id: { $ne: currentTaskId } } : {}),
    })
        .sort({ createdAt: -1 })
        .lean();

    if (previousRun) {
        return previousRun;
    }

    if (
        automation.latestRunTaskId &&
        String(automation.latestRunTaskId) !== String(currentTaskId)
    ) {
        return Task.findOne({
            _id: automation.latestRunTaskId,
            owner: userId,
            status: "completed",
        }).lean();
    }

    return null;
}

async function buildAutomationFileContext({
    userContextId,
    automation,
    userId,
    currentTaskId,
}) {
    const storageTarget = resolveStorageTarget({
        storageTarget: createAutomationStorageTarget(userContextId),
    });
    const supportingFiles = (
        await listAutomationSupportingFiles(userContextId, automation.slug)
    ).map((file) =>
        normalizeAutomationFile(file, {
            automationFileRole: "supporting_file",
        }),
    );
    const previousRun = await findPreviousRun(
        automation,
        userId,
        currentTaskId,
    );
    const previousHtmlOutputPath =
        previousRun?.automation?.htmlOutputPath ||
        automation.latestHtmlOutputPath ||
        "";
    const previousOutputFiles =
        previousRun && previousHtmlOutputPath
            ? [
                  normalizeAutomationFile(
                      {
                          blobPath: previousHtmlOutputPath,
                          name: previousHtmlOutputPath,
                          mimeType: "text/html",
                      },
                      {
                          displayFilename: "previous-run-output.html",
                          filename: getFilenameFromPath(previousHtmlOutputPath),
                          automationFileRole: "previous_run_output",
                          automationFileNote:
                              "HTML output from the previous completed automation run.",
                      },
                  ),
              ]
            : [];
    const files = [...supportingFiles, ...previousOutputFiles];
    const fileContent = [];
    for (
        let start = 0;
        start < files.length;
        start += FILE_LOOKUP_CONCURRENCY
    ) {
        const batch = files.slice(start, start + FILE_LOOKUP_CONCURRENCY);
        fileContent.push(
            ...(await Promise.all(
                batch.map((file) =>
                    prepareExistingAutomationFileReference(file, storageTarget),
                ),
            )),
        );
    }
    if (files.length) {
        console.info(
            `[automation-run] Prepared existing attachments: supporting=${supportingFiles.length}, previous=${previousOutputFiles.length}`,
        );
    }
    const previousRunText = previousRun
        ? truncateText(previousRun.data?.summary || previousRun.data?.result)
        : "";

    return {
        supportingFiles,
        previousRun,
        previousRunText,
        previousOutputFiles,
        fileContent,
    };
}

function buildAutomationFileAccessPlan(user) {
    const plan = buildFileAccessPlan({
        userContextId: user.contextId,
        userContextKey: user.contextKey,
    });

    if (user.contextId) {
        plan.push({
            kind: "user-files",
            userContextId: user.contextId,
            ...(user.contextKey ? { contextKey: user.contextKey } : {}),
        });
    }

    return plan;
}

function buildPrompt({
    automation,
    content,
    supportingFiles,
    previousRun,
    previousRunText,
    previousOutputFiles,
    inputs,
    trigger,
    outputDirectory,
}) {
    const previousRunSummary = previousRun
        ? `Previous completed run: ${previousRun._id}
Completed at: ${previousRun.updatedAt || previousRun.createdAt || "unknown"}
${previousRunText ? `Summary/output:\n${previousRunText}` : "No previous text summary was stored."}
${previousOutputFiles.length ? "The previous run's HTML output is attached as previous-run-output.html. Use it for continuity of facts and coverage. Its styling is not a user-approved template unless the user explicitly designated it as one; apply the current design brief to this new report." : ""}`
        : "No previous completed run was found.";

    const outputContract = [
        automation.outputInstructions &&
            `Requested output format:
${automation.outputInstructions}`,
        automation.producesHtml
            ? buildAutomationHtmlOutputContract({ outputDirectory })
            : !automation.outputInstructions &&
              "Return the completed automation output as Markdown or plain text.",
    ]
        .filter(Boolean)
        .join("\n\n");

    return `Run the "${automation.name}" automation.

Trigger: ${trigger}
Description: ${automation.description || "No description"}
Inputs:
\`\`\`json
${JSON.stringify(inputs || {}, null, 2)}
\`\`\`

AUTOMATION.md:
\`\`\`markdown
${content}
\`\`\`

Supporting files:
${formatFileList(supportingFiles)}

Previous run context:
${previousRunSummary}

${outputContract}`;
}

export class AutomationRunTask extends BaseTask {
    constructor() {
        super();
        this.accumulators = new Map();
    }

    get displayName() {
        return "Automation run";
    }

    get isRetryable() {
        return true;
    }

    async startRequest(job) {
        const { taskId, userId, metadata } = job.data;
        const automation = await Automation.findOne({
            _id: metadata.automationId,
            owner: userId,
        });

        if (!automation) {
            throw new Error("Automation not found");
        }
        const automationName = automation.name || automation.slug;

        const user = await User.findById(userId);
        if (!user) {
            throw new Error("User not found");
        }

        const colleague = automation.entityId
            ? await requireColleague(user, automation.entityId, {
                  runnable: true,
              })
            : null;
        metadata.colleagueName = colleague?.name || null;
        metadata.entityId = colleague?.id || null;
        const assignedId = colleague?.id || user.personalEntityId;
        const binding =
            assignedId &&
            (await findAssistantTaskConnections(assignedId, {
                withToken: true,
            }));
        if (binding) {
            const assistant =
                colleague ||
                (await requireColleague(user, assignedId, { runnable: true }));
            const { startScopedTaskRequest } = await import(
                "../scoped-automation.mjs"
            );
            return startScopedTaskRequest(job, {
                user,
                task: automation,
                assistant,
                binding,
                bindingKind: "assistant",
                ownerKeys: [],
                assistantBinding: binding,
                assistantKeys: binding.connectorKeys,
            });
        }
        // A retry gets a new destination; prior attempts cannot supply output.
        const earlierAttempts =
            metadata.outputAttemptIds ||
            (metadata.outputAttemptId ? [metadata.outputAttemptId] : []);
        metadata.outputAttemptId = randomUUID();
        metadata.outputAttemptIds = [
            ...new Set([
                ...(Array.isArray(earlierAttempts) ? earlierAttempts : []),
                metadata.outputAttemptId,
            ]),
        ];
        const outputDirectory = taskOutputDirectory(
            `automations/${automation.slug}/outputs/${taskId}`,
            metadata.outputAttemptId,
        );

        // metadata is CSFLE-encrypted as a whole object; dotted paths like
        // metadata.automationName are invalid (analyze_query / Error 51102).
        const metadataForTask = {
            ...(metadata && typeof metadata === "object" ? metadata : {}),
            automationName: automation.name,
            automationSlug: automation.slug,
        };
        await Task.findByIdAndUpdate(taskId, {
            $set: {
                metadata: metadataForTask,
                progress: 0.15,
                statusText: `Loading ${automationName} files...`,
                automationRefId: automation._id,
            },
        });

        const [content, fileContext, mcpAgentConfig] = await Promise.all([
            readAutomationContent(user.contextId, automation.slug),
            buildAutomationFileContext({
                userContextId: user.contextId,
                automation,
                userId,
                currentTaskId: taskId,
            }),
            buildMcpAgentConfigForUser(user, {
                logPrefix: "[MCP:automation]",
                headless: true,
            }),
        ]);
        const supportingFiles = fileContext.supportingFiles;
        const supportingFileNames = supportingFiles.map(
            (file) => file.displayFilename || file.filename || file.blobPath,
        );
        const previousRunOutputFileNames = fileContext.previousOutputFiles.map(
            (file) => file.displayFilename || file.filename || file.blobPath,
        );
        metadata.automationName = automation.name;
        metadata.automationSlug = automation.slug;
        metadata.supportingFileNames = supportingFileNames;
        metadata.previousRunTaskId = fileContext.previousRun?._id || null;
        metadata.previousRunOutputFileNames = previousRunOutputFileNames;

        await Task.findByIdAndUpdate(taskId, {
            $set: {
                metadata: {
                    ...metadataForTask,
                    supportingFileNames,
                    previousRunTaskId: fileContext.previousRun?._id || null,
                    previousRunOutputFileNames,
                },
                progress: 0.3,
                statusText: `Running ${automationName}...`,
            },
        });

        const fileAccessPlan = buildAutomationFileAccessPlan(user);
        const runContext = buildRunContext({
            userContextId: user.contextId,
            userContextKey: user.contextKey,
        });
        const prompt = buildPrompt({
            automation,
            content,
            supportingFiles,
            previousRun: fileContext.previousRun,
            previousRunText: fileContext.previousRunText,
            previousOutputFiles: fileContext.previousOutputFiles,
            inputs: metadata.inputs || automation.inputs,
            trigger: metadata.trigger || "manual",
            outputDirectory,
        });
        const assistantTurn = await prepareAssistantTurn(
            taskId,
            colleague?.id || user.personalEntityId,
            prompt,
        );

        const unavailableMcpServers =
            mcpAgentConfig.unavailableMcpServers || [];
        const headlessMcpNotice =
            unavailableMcpServers.length > 0
                ? `Some connected services are unavailable in this headless automation because their credentials could not be refreshed: ${unavailableMcpServers.map((server) => server.serverKey).join(", ")}. Do not try to connect or re-authenticate services during this run. If the automation depends on one of these services, explain that the user needs to reconnect it before rerunning the automation.`
                : null;
        const watchedFolderNotice =
            automation.schedule?.frequency === "files"
                ? `The watched input folder is ${automation.schedule.watchPath}. Read the changed inputs there and write results outside that folder.`
                : null;
        const systemContent = [
            colleague
                ? `You are ${colleague.name}, carrying out an assigned task. Complete the work using the user's workspace, skills, and connected tools.`
                : "You are running a scheduled task for the user. Complete the work using the user's workspace, skills, and connected tools.",
            "Complete straightforward work directly. Delegate only when an independent specialist improves the result or shortens the critical path. Use existing replies and save the requested output before optional refinements. Put independent requests in one batch; wait for their replies before dependent stages. For a user decision, use AskUser with a checkpoint naming the current stage, completed work, file paths, and what should happen after the answer. Set wait=true to suspend now, or false to continue independent work. A suspended task will resume automatically; do not poll. Save files before handoff and give parallel editors different output paths. Never infer approval from silence. NotifyUser is for updates that do not require a resumable answer.",
        ];
        // Continuations include the original brief, which names an older attempt.
        if (automation.producesHtml && assistantTurn.turn > 0) {
            systemContent.push(
                buildAutomationHtmlOutputContract({ outputDirectory }),
            );
        }
        if (watchedFolderNotice) systemContent.push(watchedFolderNotice);
        if (headlessMcpNotice) {
            systemContent.push(headlessMcpNotice);
        }

        job.signal?.throwIfAborted();
        const result = await job.client.query({
            query: QUERIES.SYS_ENTITY_AGENT,
            variables: {
                chatHistory: [
                    {
                        role: "system",
                        content: systemContent,
                    },
                    {
                        role: "user",
                        content: [
                            JSON.stringify({
                                type: "text",
                                text: assistantTurn.prompt,
                            }),
                            ...fileContext.fileContent,
                        ],
                    },
                ],
                fileAccessPlan,
                contextId: runContext.contextId,
                contextKey: runContext.contextKey,
                entityId: colleague?.id || user.personalEntityId || "",
                agentToolsToken: await issueAgentToolsToken(
                    user,
                    colleague?.id || user.personalEntityId,
                    undefined,
                    { taskId, turn: assistantTurn.turn },
                ),
                aiName: colleague?.name || user.aiName,
                aiMemorySelfModify:
                    colleague?.memoryLearning ?? user.aiMemorySelfModify,
                model:
                    colleague?.model || user.agentModel || DEFAULT_CHAT_MODEL,
                citationFormat: automation.producesHtml ? "mixed" : "markdown",
                stream: true,
                mcpConfig: mcpAgentConfig.mcpConfig,
                mcpAvailableServers: mcpAgentConfig.mcpAvailableServers,
            },
            fetchPolicy: "network-only",
            context: {
                headers: job.deadline
                    ? { "x-cortex-deadline": String(job.deadline) }
                    : {},
                fetchOptions: { signal: job.signal },
            },
        });

        const subscriptionId = result.data?.sys_entity_agent?.result;
        if (!subscriptionId) {
            throw new Error(
                "No request id returned from automation agent service",
            );
        }

        return subscriptionId;
    }

    async cancelRequest(taskId, client) {
        const task = await Task.findById(taskId);
        if (!task?.cortexRequestId) return;
        await client.mutate({
            mutation: MUTATIONS.CANCEL_REQUEST,
            variables: { requestId: task.cortexRequestId },
            context: { fetchOptions: { signal: AbortSignal.timeout(10_000) } },
        });
        this.clearAccumulator(taskId);
    }

    getAccumulator(taskId) {
        if (!this.accumulators.has(taskId)) {
            this.accumulators.set(taskId, new StreamAccumulator());
        }
        return this.accumulators.get(taskId);
    }

    clearAccumulator(taskId) {
        this.accumulators.delete(taskId);
    }

    async handleProgress(taskId, rawData, dataObject, rawInfo, infoObject) {
        const accumulator = this.getAccumulator(taskId);

        if (infoObject && typeof infoObject === "object") {
            accumulator.processInfo(infoObject);
        } else if (rawInfo) {
            accumulator.processInfo(rawInfo);
        }

        if (rawData) {
            accumulator.processResult(rawData);
            return;
        }

        const fallbackResult = coerceAutomationResultText(dataObject);
        if (fallbackResult) {
            accumulator.processResult(JSON.stringify(fallbackResult));
        }
    }

    async saveAutomationResult({ taskId, userId, metadata, rawResult, tool }) {
        const automation = await Automation.findOne({
            _id: metadata.automationId,
            owner: userId,
        });

        if (!automation) {
            throw new Error("Automation not found");
        }
        const automationName = automation.name || automation.slug;

        const user = await User.findById(userId);
        if (!user) {
            throw new Error("User not found");
        }

        let parsed = parseAutomationResult(rawResult, automation.producesHtml);
        if (automation.producesHtml) {
            parsed = await resolveTaskHtmlOutput({
                parsed,
                directory: taskOutputDirectory(
                    `automations/${metadata.automationSlug || automation.slug}/outputs/${taskId}`,
                    metadata.outputAttemptId,
                ),
                readFile: (path) =>
                    readTaskOutputFile(
                        path,
                        createAutomationStorageTarget(user.contextId),
                        user,
                    ),
                sanitize: sanitizeGeneratedHtml,
            });
        }
        if (automation.producesHtml) assertNewAutomationCitations(parsed);
        const update = {
            data: {
                summary:
                    parsed.summary ||
                    (parsed.html ? "Automation completed." : rawResult),
                result: automation.producesHtml
                    ? JSON.stringify({
                          summary: parsed.summary,
                          html: parsed.html,
                          widgetHtml: parsed.widgetHtml,
                      })
                    : rawResult,
                ...(parsed.publishing
                    ? { outputPublishing: parsed.publishing }
                    : {}),
                tool,
                supportingFiles: metadata.supportingFileNames || [],
                previousRunTaskId: metadata.previousRunTaskId || null,
                previousRunOutputFiles:
                    metadata.previousRunOutputFileNames || [],
            },
            statusText: `Saving ${automationName} output...`,
        };

        let automationOutputUpdate;
        if (automation.producesHtml && parsed.html) {
            const html = parsed.html;
            const htmlOutputPath = await writeAutomationOutputFile({
                userContextId: user.contextId,
                slug: automation.slug,
                taskId,
                filename: "index.html",
                content: html,
                mimeType: "text/html",
            });

            update["automation.htmlOutputPath"] = htmlOutputPath;
            update["automation.htmlOutputPreview"] = buildHtmlPreview(html);
            update["automation.outputPath"] =
                `automations/${automation.slug}/outputs/${taskId}`;

            automationOutputUpdate = {
                $set: {
                    latestRunTaskId: taskId,
                    latestHtmlOutputPath: htmlOutputPath,
                },
            };

            if (parsed.widgetHtml) {
                const widgetHtml = parsed.widgetHtml;
                const widgetHtmlOutputPath = await writeAutomationOutputFile({
                    userContextId: user.contextId,
                    slug: automation.slug,
                    taskId,
                    filename: "widget.html",
                    content: widgetHtml,
                    mimeType: "text/html",
                });
                update["automation.widgetHtmlOutputPath"] =
                    widgetHtmlOutputPath;
                automationOutputUpdate.$set.latestWidgetHtmlOutputPath =
                    widgetHtmlOutputPath;
            } else {
                automationOutputUpdate.$unset = {
                    latestWidgetHtmlOutputPath: 1,
                };
            }

            if (
                Buffer.byteLength(JSON.stringify(update.data), "utf8") >
                MAX_INLINE_AUTOMATION_DATA_BYTES
            ) {
                // Preserve the full result before storing a small receipt.
                // HTML readers already use these per-run file paths.
                const resultFilePath = await writeAutomationOutputFile({
                    userContextId: user.contextId,
                    slug: automation.slug,
                    taskId,
                    filename: "result.json",
                    content: JSON.stringify(update.data),
                    mimeType: "application/json",
                });
                const summary = truncateText(update.data.summary);
                update.data = {
                    ...update.data,
                    summary,
                    result: JSON.stringify({
                        summary,
                        htmlOutputPath,
                        widgetHtmlOutputPath:
                            update["automation.widgetHtmlOutputPath"] || null,
                    }),
                    resultFilePath,
                    ...(Buffer.byteLength(JSON.stringify(tool || {})) > 32768
                        ? { tool: { detailsFilePath: resultFilePath } }
                        : {}),
                };
            }
        }

        await Task.findByIdAndUpdate(taskId, update);

        if (automationOutputUpdate) {
            await Automation.findByIdAndUpdate(
                automation._id,
                automationOutputUpdate,
            );
        }

        await Automation.findByIdAndUpdate(automation._id, {
            $set: {
                lastRunAt: new Date(),
                timeoutBackoffUntil: null,
                nextRunAt: automation.enabled
                    ? calculateNextRunAt(
                          automation.schedule,
                          automation.timezone,
                      )
                    : null,
            },
            $unset: { schedulerLockedAt: 1 },
        });

        return update.data;
    }

    async handleCompletion(taskId, dataObject, infoObject, metadata) {
        const accumulator = this.accumulators.get(taskId);
        const accumulatedResult = accumulator?.streamingMessage || "";
        const rawResult =
            accumulatedResult || coerceAutomationResultText(dataObject);
        const tool = buildAutomationToolInfo(
            accumulator?.getAccumulatedInfo(),
            infoObject,
        );

        try {
            if (await parkAssistantTurn(taskId, rawResult))
                return { assistantWaiting: true };
            return await this.saveAutomationResult({
                taskId,
                userId: metadata.userId,
                metadata,
                rawResult,
                tool,
            });
        } catch (error) {
            if (error.code === TASK_HTML_OUTPUT_ERROR) {
                // data is encrypted as a whole object. Keep diagnostic output
                // out of result/summary so it cannot become a displayed report.
                try {
                    await Task.findByIdAndUpdate(taskId, {
                        $set: {
                            data: {
                                outputPublishingFailure:
                                    buildHtmlPublishingFailure(
                                        rawResult,
                                        taskOutputDirectory(
                                            `automations/${metadata.automationSlug}/outputs/${taskId}`,
                                            metadata.outputAttemptId,
                                        ),
                                    ),
                            },
                        },
                    });
                } catch (diagnosticError) {
                    console.warn(
                        "Could not retain automation publishing diagnostics",
                        diagnosticError?.name,
                    );
                }
            }
            const failure = await this.handleError(taskId, error, metadata);
            // Publishing failures must not replay the agent tools.
            if (
                [TASK_HTML_OUTPUT_ERROR, "HTML_CITATION_FORMAT"].includes(
                    error.code,
                )
            )
                return failure;
            throw error;
        } finally {
            this.clearAccumulator(taskId);
        }
    }

    async handleError(taskId, error, metadata) {
        this.clearAccumulator(taskId);
        if (metadata?.automationId) {
            await Automation.findByIdAndUpdate(metadata.automationId, {
                $unset: { schedulerLockedAt: 1 },
            }).catch(() => {});
        }
        return { error: error.message || "Automation failed" };
    }
}

const automationRunTask = new AutomationRunTask();

export default automationRunTask;
