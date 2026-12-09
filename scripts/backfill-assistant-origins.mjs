// Run against the intended MONGO_URI. Preview by default, then repeat with --apply.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { MongoClient } from "mongodb";

// After explicit owner-requested roles were introduced, a receipt alone cannot
// distinguish them from autonomous team creations. Keep ambiguous rows visible.
const beforeExplicitRequests = new Date("2026-11-26T11:19:20Z");

export async function backfillAssistantOrigins(db, { apply = false } = {}) {
    const tasks = db.collection("tasks");
    const users = db.collection("users");
    const entities = db.collection("entities");
    const counts = { tasks: 0, eligible: 0, updated: 0 };
    const cursor = tasks
        .find(
            { "assistantCreations.0": { $exists: true } },
            { projection: { owner: 1, assistantCreations: 1 } },
        )
        .batchSize(100);
    for await (const task of cursor) {
        counts.tasks++;
        if (!task.owner || !Array.isArray(task.assistantCreations)) continue;
        const owner = await users.findOne(
            { _id: task.owner },
            { projection: { contextId: 1 } },
        );
        if (typeof owner?.contextId !== "string" || !owner.contextId) continue;
        const ids = task.assistantCreations
            .filter(
                (key) =>
                    typeof key === "string" &&
                    key.length > 0 &&
                    key.length <= 160,
            )
            .map(
                (key) =>
                    "colleague-" +
                    createHash("sha256")
                        .update(
                            JSON.stringify([
                                owner.contextId,
                                "specialist:" + key,
                            ]),
                        )
                        .digest("hex"),
            );
        if (!ids.length) continue;
        const filter = {
            id: { $in: ids },
            kind: "colleague",
            colleagueOwnerId: owner.contextId,
            assocUserIds: [owner.contextId],
            assistantOrigin: { $exists: false },
            createdAt: { $lt: beforeExplicitRequests },
        };
        if (apply) {
            const result = await entities.updateMany(filter, {
                $set: { assistantOrigin: "team" },
            });
            counts.eligible += result.matchedCount;
            counts.updated += result.modifiedCount;
        } else {
            // Multiple tasks may have retried the same creation key.
            counts.eligible += await entities.countDocuments(filter);
        }
    }
    return counts;
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    const [database, flag, ...extra] = process.argv.slice(2);
    if (
        !database ||
        (flag && flag !== "--apply") ||
        extra.length ||
        !process.env.MONGO_URI
    )
        throw new Error(
            "Usage: MONGO_URI=… node scripts/backfill-assistant-origins.mjs <database> [--apply]",
        );
    const client = new MongoClient(process.env.MONGO_URI, {
        maxPoolSize: 2,
        serverSelectionTimeoutMS: 10000,
    });
    try {
        const db = client.db();
        if (database !== db.databaseName)
            throw new Error(
                "Database name does not match the supplied connection",
            );
        console.log(
            JSON.stringify(
                await backfillAssistantOrigins(db, {
                    apply: flag === "--apply",
                }),
            ),
        );
    } finally {
        await client.close();
    }
}
