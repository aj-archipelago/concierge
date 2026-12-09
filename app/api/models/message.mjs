import mongoose from "mongoose";
import { taskSchema } from "./task.mjs";

// Embedded task snapshots live inside CSFLE-encrypted `chats.messages` and
// `chat_messages.message`. Remove private `select: false` paths from the
// embedded clone so Mongoose strips them on save without injecting dotted
// `messages.task.*` / `message.task.*` exclusions that Cosmos DB rejects with
// "Unsupported projection option: task".
const embeddedTaskSchema =
    typeof taskSchema?.clone === "function" ? taskSchema.clone() : taskSchema;
if (typeof embeddedTaskSchema?.remove === "function") {
    embeddedTaskSchema.remove([
        "assistantContext",
        "assistantTeam",
        "assistantOutcome",
    ]);
}
if (typeof embeddedTaskSchema?.clearIndexes === "function") {
    embeddedTaskSchema.clearIndexes();
}

const validatePayload = (value) =>
    typeof value === "string" ||
    (Array.isArray(value) && value.every((item) => typeof item === "string"));

export const messageSchema = new mongoose.Schema(
    {
        payload: {
            type: mongoose.Schema.Types.Mixed,
            required: true,
            validate: [
                validatePayload,
                "Payload should be a string or an array of strings",
            ],
        },
        sender: { type: String, required: true },
        tool: { type: String, default: null },
        sentTime: { type: String, required: true },
        direction: { type: String, required: true },
        position: { type: String, required: true },
        entityId: { type: String, default: null },
        taskId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Task",
            default: null,
        },
        task: embeddedTaskSchema,
        isServerGenerated: { type: Boolean, default: false },
        ephemeralContent: { type: String, default: null },
        thinkingDuration: { type: Number, default: 0 },
        toolCalls: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    { timestamps: true },
);
