// Run in the selected deployment environment before activating the new workers.
// Without --apply or --verify-only this prints the plan and opens no connection.
import { ASSISTANT_MESSAGE_PENDING_INDEX } from "../app/api/models/assistant-message-indexes.mjs";

const plan = {
    notifications: [
        { key: { assistantRootId: 1 }, name: "assistantRootId_1" },
        { key: { createdAt: -1, _id: -1 }, name: "createdAt_-1__id_-1" },
    ],
    taskpublications: [{ key: { automationId: 1 }, name: "automationId_1" }],
    assistanttaskconnections: [{ key: { owner: 1 }, name: "owner_1" }],
    pathways: [{ key: { updatedAt: -1 }, name: "updatedAt_-1" }],
    shares: [{ key: { updatedAt: -1 }, name: "updatedAt_-1" }],
    appletshareddatarevisions: [
        {
            key: { revision: -1, createdAt: -1 },
            name: "revision_-1_createdAt_-1",
        },
    ],
    tasks: [
        {
            // Cosmos needs the equality fields in the explicit sort too.
            key: { owner: 1, assistantEntityId: 1, createdAt: -1 },
            name: "owner_1_assistantEntityId_1_createdAt_-1",
        },
        {
            key: { owner: 1, assistantEntityId: 1, updatedAt: -1 },
            name: "owner_1_assistantEntityId_1_updatedAt_-1",
        },
        {
            // Team pagination sorts by this exact pair in Cosmos DB.
            key: { createdAt: -1, _id: -1 },
            name: "createdAt_-1__id_-1",
        },
        {
            key: { dispatchPending: 1, createdAt: 1 },
            name: "dispatchPending_1_createdAt_1",
        },
        {
            key: { type: 1, status: 1, createdAt: 1 },
            name: "type_1_status_1_createdAt_1",
        },
        {
            key: { owner: 1, automationRefId: 1, type: 1, status: 1 },
            name: "owner_1_automationRefId_1_type_1_status_1",
        },
    ],
    assistantmessages: [
        ASSISTANT_MESSAGE_PENDING_INDEX,
        {
            key: { createdAt: 1, _id: 1 },
            name: "createdAt_1__id_1",
        },
    ],
    automations: [
        { key: { entityId: 1 }, name: "entityId_1" },
        {
            // Cosmos requires the compound index to match the sort fields;
            // an equality filter on enabled does not permit an index prefix.
            key: { nextRunAt: 1, _id: 1 },
            name: "nextRunAt_1__id_1",
        },
    ],
};
const apply = process.argv.includes("--apply");
const verifyOnly = process.argv.includes("--verify-only");
if (apply && verifyOnly) throw new Error("Choose --apply or --verify-only.");
const collectionName = process.argv
    .find((argument) => argument.startsWith("--collection="))
    ?.slice("--collection=".length);
if (collectionName && !Object.hasOwn(plan, collectionName)) {
    throw new Error(`Unknown background collection: ${collectionName}`);
}
const selectedPlan = collectionName
    ? { [collectionName]: plan[collectionName] }
    : plan;
if (!apply && !verifyOnly) {
    console.log(JSON.stringify(selectedPlan, null, 2));
} else {
    const { MongoClient } = await import("mongodb");
    if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
    // Index metadata does not need CSFLE. Index builds can outlive the normal
    // application's 45-second socket timeout, especially on Cosmos DB.
    const client = new MongoClient(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 30000,
        socketTimeoutMS: 300000,
    });
    try {
        await client.connect();
        for (const [name, indexes] of Object.entries(selectedPlan)) {
            const collection = client.db().collection(name);
            for (const index of apply ? indexes : []) {
                console.log(`Ensuring ${name}.${index.name}`);
                await collection.createIndex(index.key, {
                    name: index.name,
                    maxTimeMS: 240000,
                });
            }
            const installed = await collection.listIndexes().toArray();
            for (const index of indexes) {
                if (
                    !installed.some(
                        (entry) =>
                            entry.name === index.name &&
                            JSON.stringify(entry.key) ===
                                JSON.stringify(index.key),
                    )
                ) {
                    throw new Error(
                        `Index verification failed: ${name}.${index.name}`,
                    );
                }
            }
            console.log(
                `Verified ${indexes.length} background indexes on ${name}`,
            );
            if (name === "assistantmessages") {
                // Metadata alone did not catch the production Cosmos sort failure.
                // Verify the actual scheduler read without loading message payloads.
                await collection
                    .find({ status: "pending" }, { projection: { _id: 1 } })
                    .sort(ASSISTANT_MESSAGE_PENDING_INDEX.key)
                    .limit(1)
                    .maxTimeMS(10000)
                    .toArray();
                console.log("Verified pending assistant-message read");
            }
        }
    } finally {
        await client.close();
    }
}
