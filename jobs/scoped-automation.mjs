import { requireColleague } from "../app/api/utils/colleagues.js";
import { createHmac } from "node:crypto";
import { listMediaFiles } from "../app/api/utils/media-service-utils.js";
import { fetchPublicFileBytes } from "../app/api/utils/publicMediaUrlValidation.js";
import { gql } from "@apollo/client/index.js";
import {
    normalizeAutomationFile,
    prepareExistingAutomationFileReference,
} from "./tasks/automation-run.mjs";

import User from "../app/api/models/user.mjs";

import {
    grantsEnabled,
    signStorageGrant,
} from "../app/api/utils/storage-grants.mjs";
import { buildMcpAgentConfigForUser } from "../app/api/utils/mcp-agent-config.js";
import {
    readAutomationContent,
    listAutomationSupportingFiles,
    buildAutomationHtmlOutputContract,
} from "../app/api/automations/utils.js";
import {
    createAutomationStorageTarget,
    createAppletSharedStorageTarget,
} from "../src/utils/storageTargets.js";

import { DEFAULT_CHAT_MODEL } from "../src/utils/constants.js";

const publishedAgent = gql`
    query PublishedTask(
        $scope: String!
        $chatHistory: [MultiMessage]!
        $contextId: String!
        $entityId: String!
        $model: String!
        $mcpConfig: String
    ) {
        sys_entity_agent(
            publishedTaskScope: $scope
            chatHistory: $chatHistory
            contextId: $contextId
            entityId: $entityId
            model: $model
            mcpConfig: $mcpConfig
            stream: true
        ) {
            result
            errors
        }
    }
`;

async function loadTaskConnections(user, ownerKeys, binding, attachedKeys) {
    if (attachedKeys.some((key) => !binding?.connectorKeys.includes(key)))
        throw new Error("An Assistant connection was removed");
    // Refresh each account once, including when it supplies both sets of connections.
    const sameOwner = binding && String(binding.owner) === String(user._id);
    const ownKeys = sameOwner
        ? [...new Set([...ownerKeys, ...attachedKeys])]
        : ownerKeys;
    async function load(account, keys) {
        if (!keys.length) return {};
        if (!account) throw new Error("The connection owner is unavailable");
        const config = await buildMcpAgentConfigForUser(account, {
            headless: true,
            allowedServerKeys: keys,
        });
        const transport = JSON.parse(config.mcpConfig || "{}");
        if (keys.some((key) => !Object.hasOwn(transport, key)))
            throw new Error("A Task connection is unavailable");
        return transport;
    }
    const own = await load(user, ownKeys);
    if (sameOwner || !attachedKeys.length) return own;
    const author = await User.findById(binding.owner);
    if (!author || !(await requireColleague(author, binding._id)).isOwner)
        throw new Error("Assistant connection owner is unavailable");
    return { ...own, ...(await load(author, attachedKeys)) };
}
export async function startScopedTaskRequest(
    job,
    {
        user,
        task,
        assistant,
        binding,
        bindingKind,
        ownerKeys,
        assistantBinding,
        assistantKeys,
    },
) {
    const { metadata, taskId } = job.data;
    const [instructions, listed, transport] = await Promise.all([
        readAutomationContent(user.contextId, task.slug),
        listAutomationSupportingFiles(user.contextId, task.slug, {
            throwOnError: true,
        }),
        loadTaskConnections(user, ownerKeys, assistantBinding, assistantKeys),
    ]);
    if (!instructions.trim())
        throw new Error("Task instructions are unavailable");

    const root = `automations/${task.slug}/`;
    const files = listed.map((file) => normalizeAutomationFile(file));
    const targets = [
        {
            owner: user.contextId,
            path: root + "AUTOMATION.md",
            actions: ["read"],
        },
    ];
    const attachments = [];
    for (const file of files) {
        if (
            !file.blobPath.startsWith(root) ||
            file.blobPath.startsWith(root + "outputs/")
        )
            throw new Error("Invalid supporting file");
        attachments.push(
            await prepareExistingAutomationFileReference(
                file,
                createAutomationStorageTarget(user.contextId),
            ),
        );
    }
    const materialInstructions = [];
    if (assistant.agentContext) {
        const match = /^applet-shared:([a-f0-9]{24})$/.exec(
            assistant.agentContext,
        );
        if (!match) throw new Error("Invalid Assistant material context");
        const storage = createAppletSharedStorageTarget(match[1]);
        const materials = await listMediaFiles({
            storageTarget: storage,
            throwOnError: true,
        });
        let remaining = 200000;
        for (const entry of materials) {
            const file = normalizeAutomationFile(entry);
            const path = file.blobPath.replace(/^applet-shared\//, "");
            if (
                path === "AGENTS.md" ||
                (path.startsWith("skills/") && path.endsWith("/SKILL.md"))
            ) {
                const bytes = await fetchPublicFileBytes(
                    file.shortLivedUrl || file.url,
                    { maxBytes: remaining },
                );
                remaining -= bytes.length;
                materialInstructions.push(path + "\n" + bytes.toString("utf8"));
            } else {
                attachments.push(
                    await prepareExistingAutomationFileReference(file, storage),
                );
            }
        }
    }
    // Prove this worker resolved the Assistant for this invocation. A
    // restricted agent never needs the owner's shell or storage browser.
    const claims = [
        bindingKind,
        binding._id,
        String(taskId),
        assistant.id,
        user.contextId,
        Date.now() + 300000,
    ];
    const scope = JSON.stringify([
        ...claims,
        createHmac("sha256", binding.bridgeToken)
            .update(JSON.stringify(claims))
            .digest("hex"),
    ]);
    const defaultOutput = task.producesHtml
        ? "Return the complete HTML document."
        : "Return the completed output as Markdown or plain text.";
    const output = [
        task.outputInstructions || defaultOutput,
        bindingKind === "assistant" &&
            task.producesHtml &&
            buildAutomationHtmlOutputContract(),
    ]
        .filter(Boolean)
        .join("\n\n");
    const brief = [
        ...materialInstructions,
        task.name,
        task.description,
        instructions,
        task.inputs && "Default inputs: " + JSON.stringify(task.inputs),
        "Output format: " + output,
    ]
        .filter(Boolean)
        .join("\n\n");
    const query = await job.client.query({
        query: publishedAgent,
        variables: {
            scope,
            contextId: String(taskId),
            entityId: assistant.id,
            model: assistant.model || DEFAULT_CHAT_MODEL,
            mcpConfig: Object.keys(transport).length
                ? JSON.stringify(transport)
                : null,
            chatHistory: [
                { role: "system", content: [brief] },
                {
                    role: "user",
                    content: [
                        JSON.stringify({
                            type: "text",
                            text: JSON.stringify({
                                text: metadata.text,
                                inputs: metadata.inputs,
                                promptNames: metadata.promptNames,
                            }),
                        }),
                        ...attachments,
                    ],
                },
            ],
        },
        fetchPolicy: "no-cache",
        context: {
            fetchOptions: {
                signal: job.signal,
                publishedTaskGrant: grantsEnabled()
                    ? await signStorageGrant(user, targets, {
                          processFiles: false,
                      })
                    : undefined,
            },
            headers: job.deadline
                ? { "x-cortex-deadline": String(job.deadline) }
                : {},
        },
    });
    const requestId = query.data?.sys_entity_agent?.result;
    if (!requestId || query.data.sys_entity_agent.errors?.length)
        throw new Error("Published Task did not start");
    return requestId;
}
