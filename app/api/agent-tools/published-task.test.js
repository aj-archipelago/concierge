/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { POST } from "./route";
import { manageTaskPublication } from "../utils/task-publication";
import Automation from "../models/automation.js";
import Publication from "../models/task-publication.js";
import Task from "../models/task.mjs";
import Pathway from "../models/pathway";
import Prompt from "../models/prompt";
import Workspace from "../models/workspace";
import { randomBytes } from "node:crypto";
jest.mock("../../../src/db.mjs", () => ({ connectToDatabase: jest.fn() }));
jest.mock("../utils/colleagues.js", () => ({
    requireColleague: jest.fn(async () => ({ id: "assistant" })),
}));
jest.mock("bullmq", () => ({
    Queue: class {
        async add(name, data) {
            return { id: String(data.taskId) };
        }
    },
}));
jest.mock("../utils/redis.mjs", () => ({ getRedisConnection: jest.fn() }));
let server;
beforeAll(async () => {
    server = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(server.getUri());
}, 60000);
afterAll(async () => {
    await mongoose.disconnect();
    await server?.stop();
});
test("a disabled Task takes over an owner's named Workspace; retries and reads stay bound to the invocation", async () => {
    const owner = new mongoose.Types.ObjectId();
    const user = {
        _id: owner,
        username: "published@example.org",
        contextId: "publisher-context",
        personalEntityId: "assistant",
    };
    const task = await Automation.create({
        owner,
        slug: "weekly",
        name: "Weekly",
        path: "automations/weekly",
        enabled: false,
    });
    const pathway = await Pathway.create({
        owner,
        name: "weekly_updates",
        model: "model",
        secret: "unused",
    });
    const prompt = new mongoose.Types.ObjectId();
    await Prompt.collection.insertOne({ _id: prompt, title: "Email" });
    const workspace = await Workspace.create({
        owner,
        published: true,
        pathway: pathway._id,
        prompts: [prompt],
        slug: "weekly-source",
        name: "Weekly source",
    });
    const published = await manageTaskPublication(user, task._id, "PUT", {
        pathwayName: pathway.name,
    });
    expect(published.query).toContain('pathwayName: "weekly_updates"');
    const address = new URL(published.url);
    expect(address.search + address.username + address.password).toBe("");
    expect(published.pathwayName).toBe("weekly_updates");
    const publication = await Publication.findOne({ owner })
        .select("+bridgeToken")
        .lean();
    const nonce = randomBytes(32).toString("hex");
    function invoke(action, extra = {}, token = publication.bridgeToken) {
        return POST(
            new Request("https://concierge.example/api/agent-tools", {
                method: "POST",
                headers: {
                    Authorization: "Bearer " + token,
                    "x-task-endpoint": publication._id,
                },
                body: JSON.stringify({
                    action,
                    receipt: nonce,
                    text: "Six tickets",
                    promptNames: ["Email"],
                    ...extra,
                }),
            }),
        );
    }
    expect((await invoke("start", {}, "X".repeat(43))).status).toBe(403);
    const concurrent = await Promise.all([invoke("start"), invoke("start")]);
    expect(concurrent.map((r) => r.status)).toEqual([200, 200]);
    expect(
        await Task.countDocuments({ owner, type: "published-task-run" }),
    ).toBe(1);
    expect((await invoke("start", { text: "different inputs" })).status).toBe(
        409,
    );
    const html =
        "<html>" +
        Array.from(
            { length: 6 },
            (_, i) =>
                `<article>TEST-${i + 1}${i === 3 ? '<img src="https://example.org/weekly.png">' : ""}</article>`,
        ).join("") +
        "</html>";
    await Task.updateOne(
        { owner },
        { $set: { status: "completed", data: { result: html } } },
    );
    expect(await (await invoke("status")).json()).toEqual({
        status: "completed",
        result: html,
    });
    expect((await invoke("status", { receipt: "f".repeat(64) })).status).toBe(
        404,
    );
    await manageTaskPublication(user, task._id, "DELETE", {
        pathwayName: pathway.name,
    });
    expect((await invoke("start")).status).toBe(403);
    expect((await Workspace.findById(workspace._id)).pathway).toEqual(
        pathway._id,
    );
});
