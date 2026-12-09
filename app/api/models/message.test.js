/** @jest-environment node */
import mongoose from "mongoose";
import Chat from "./chat.mjs";
import ChatMessage from "./chat-message.mjs";
import Task from "./task.mjs";

describe("messageSchema embedded task projection safety", () => {
    const id = new mongoose.Types.ObjectId();

    it("does not inject nested task exclusion projections into Chat or ChatMessage queries", () => {
        const queries = [
            Chat.findOne({ _id: id }),
            Chat.findOneAndDelete({ _id: id }),
            Chat.findOneAndUpdate(
                { _id: id },
                { $set: { title: "Updated" } },
                { new: true },
            ),
            ChatMessage.findOne({ chatId: id }),
            ChatMessage.find({ chatId: id }),
            ChatMessage.findOneAndUpdate(
                { _id: id },
                { $set: { sequence: 1 } },
                { new: true },
            ),
        ];

        for (const query of queries) {
            query._applyPaths();
            const fields = query._fieldsForExec() || {};
            const nestedTaskKeys = Object.keys(fields).filter((key) =>
                /(^|\.)task\./.test(key),
            );
            expect(nestedTaskKeys).toEqual([]);
        }
    });

    it("preserves private select:false exclusions on top-level Task queries", () => {
        const query = Task.findOne({ _id: id });
        query._applyPaths();
        expect(query._fieldsForExec()).toEqual({
            assistantContext: 0,
            assistantTeam: 0,
            assistantOutcome: 0,
        });
    });

    it("strips private task fields from embedded message snapshots", () => {
        const doc = new ChatMessage({
            chatId: id,
            generationId: id,
            sequence: 1,
            messageId: id,
            message: {
                payload: "Hello",
                sender: "concierge",
                sentTime: new Date().toISOString(),
                direction: "incoming",
                position: "single",
                task: {
                    owner: id,
                    type: "assistant-run",
                    statusText: "Done",
                    assistantContext: { secret: "ctx" },
                    assistantTeam: { secret: "team" },
                    assistantOutcome: { secret: "outcome" },
                },
            },
        });
        const plainTask = doc.message.task.toObject();
        expect(plainTask.statusText).toBe("Done");
        expect(plainTask.assistantContext).toBeUndefined();
        expect(plainTask.assistantTeam).toBeUndefined();
        expect(plainTask.assistantOutcome).toBeUndefined();
    });
});
