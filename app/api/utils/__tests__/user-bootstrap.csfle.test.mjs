// MONGOCRYPT_PATH=/path/to/mongo_crypt_v1 node --test <this file>
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "../../models/user.mjs";
import { initializeUserContext } from "../user-bootstrap.mjs";

test("legacy logins agree on one encrypted key and preserve existing keys", async (t) => {
    assert.ok(
        process.env.MONGOCRYPT_PATH,
        "Set MONGOCRYPT_PATH to the CSFLE query analyzer",
    );
    const server = await MongoMemoryServer.create();
    process.env.MONGO_URI = server.getUri("bootstrap_test");
    process.env.MONGO_ENCRYPTION_KEY = randomBytes(96).toString("base64");
    const raw = new MongoClient(process.env.MONGO_URI);
    const { connectToDatabase, closeDatabaseConnection } = await import(
        "../../../../src/db.mjs"
    );
    t.after(async () => {
        await closeDatabaseConnection();
        await raw.close();
        await server.stop();
    });
    await raw.connect();
    await connectToDatabase();
    const users = raw.db().collection("users");
    for (const oldKey of [undefined, null, "", "existing-key"]) {
        const _id = new ObjectId();
        const record = {
            _id,
            userId: String(_id),
            uploadedDocs: [{ filename: "legacy.pdf" }],
        };
        // Explicit null predates encryption. String fixtures must be encrypted.
        if (typeof oldKey === "string") {
            await User.collection.insertOne({ ...record, contextKey: oldKey });
        } else {
            await users.insertOne(
                oldKey === null ? { ...record, contextKey: null } : record,
            );
        }
        const before = await users.findOne({ _id });
        const copies = await Promise.all(
            Array.from({ length: 5 }, () => User.findById(_id)),
        );
        const results = await Promise.all(copies.map(initializeUserContext));
        const stored = await User.findById(_id);
        const after = await users.findOne({ _id });
        assert.equal(after.contextKey.sub_type, 6);
        assert.deepEqual(after.uploadedDocs, before.uploadedDocs);
        if (oldKey) {
            assert.equal(stored.contextKey, oldKey);
            assert.deepEqual(after.contextKey, before.contextKey);
        } else {
            assert.match(stored.contextKey, /^[a-f0-9]{64}$/);
        }
        for (const result of results) {
            assert.equal(result.contextKey, stored.contextKey);
            assert.equal(result.contextId, stored.contextId);
        }
    }
});
