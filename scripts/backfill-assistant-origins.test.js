/** @jest-environment node */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient } from "mongodb";

it("classifies only verified historical creations for the exact owner and can rerun", async () => {
    const server = await MongoMemoryServer.create();
    const database = "origins_test";
    const uri = server.getUri(database);
    const client = new MongoClient(uri);
    const run = async (...args) => {
        const { stdout } = await promisify(execFile)(
            process.execPath,
            ["scripts/backfill-assistant-origins.mjs", ...args],
            {
                env: { ...process.env, MONGO_URI: uri },
            },
        );
        return JSON.parse(stdout);
    };
    try {
        const db = client.db();
        const id = (key) =>
            "colleague-" +
            createHash("sha256")
                .update(JSON.stringify(["account", "specialist:" + key]))
                .digest("hex");
        const keys = [
            "old",
            "recent",
            "manual",
            "requested",
            "foreign",
            "invalid",
            "undated",
        ];
        const old = {
            kind: "colleague",
            colleagueOwnerId: "account",
            assocUserIds: ["account"],
            createdAt: new Date("2026-11-20"),
        };
        await db
            .collection("users")
            .insertOne({ _id: "user", contextId: "account" });
        await db
            .collection("tasks")
            .insertOne({ owner: "user", assistantCreations: keys });
        await db.collection("entities").insertMany([
            { ...old, id: id("old") },
            { ...old, id: id("unreceipted") },
            { ...old, id: id("recent"), createdAt: new Date("2026-11-27") },
            { ...old, id: id("manual"), assistantOrigin: "manual" },
            { ...old, id: id("requested"), assistantOrigin: "requested" },
            {
                ...old,
                id: id("foreign"),
                colleagueOwnerId: "other",
                assocUserIds: ["other"],
            },
            { ...old, id: id("invalid"), assocUserIds: ["other"] },
            {
                kind: "colleague",
                colleagueOwnerId: "account",
                assocUserIds: ["account"],
                id: id("undated"),
            },
        ]);
        await expect(run("wrong", "--apply")).rejects.toThrow(/does not match/);
        expect(await run(database)).toMatchObject({ eligible: 1, updated: 0 });
        expect(await run(database, "--apply")).toMatchObject({
            eligible: 1,
            updated: 1,
        });
        expect(await run(database, "--apply")).toMatchObject({
            eligible: 0,
            updated: 0,
        });
        expect(
            (await db.collection("entities").findOne({ id: id("old") }))
                .assistantOrigin,
        ).toBe("team");
    } finally {
        await client.close();
        await server.stop();
    }
}, 30000);
