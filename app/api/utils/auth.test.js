/**
 * @jest-environment node
 */

import mongoose from "mongoose";
import { Buffer } from "buffer";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "../models/user.mjs";
import { getCurrentUser } from "./auth";
import { headers, cookies } from "next/headers";
import { getClient } from "../../../src/graphql";
import {
    initializeUserContext,
    UserBootstrapError,
} from "./user-bootstrap.mjs";

jest.mock("next/headers", () => ({
    headers: jest.fn(),
    cookies: jest.fn(),
}));

jest.mock("../../../config", () => ({
    auth: {
        provider: "entra",
    },
    cortex: {
        defaultChatModel: "test-model",
    },
}));

jest.mock("../../../src/graphql", () => ({
    getClient: jest.fn(),
    SYS_ENTITY_UPSERT_PERSONAL: "SYS_ENTITY_UPSERT_PERSONAL",
}));

function createDeferred() {
    let resolve;
    const promise = new Promise((innerResolve) => {
        resolve = innerResolve;
    });
    return { promise, resolve };
}

async function waitForExpectation(expectation, timeoutMs = 1000) {
    const deadline = Date.now() + timeoutMs;
    let lastError;

    while (Date.now() < deadline) {
        try {
            expectation();
            return;
        } catch (error) {
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
    }

    throw lastError || new Error("Timed out waiting for expectation");
}

const encodePrincipal = (claims) =>
    Buffer.from(JSON.stringify({ claims }), "utf8").toString("base64");

describe("getCurrentUser personal entity provisioning", () => {
    let mongoServer;
    let originalWindow;
    let originalEnvironment;

    beforeAll(async () => {
        process.env.NEXT_RUNTIME = "nodejs";
        process.env.SUPPRESS_JEST_WARNINGS = "1";
        delete process.env.ENTRA_AUTHORIZED_TENANT_IDS;

        mongoServer = await MongoMemoryServer.create({
            instance: {
                ip: "127.0.0.1",
            },
        });
        await mongoose.connect(mongoServer.getUri());
    });

    afterAll(async () => {
        await mongoose.disconnect();
        await mongoServer.stop();
    });

    beforeEach(async () => {
        await User.deleteMany({});
        jest.clearAllMocks();
        originalWindow = global.window;
        originalEnvironment = { ...process.env };
        global.window = undefined;

        headers.mockReturnValue(
            new Map([
                ["X-MS-CLIENT-PRINCIPAL-ID", "user-1"],
                ["X-MS-CLIENT-PRINCIPAL-NAME", "user-1@example.com"],
            ]),
        );
        cookies.mockReturnValue({
            get: jest.fn().mockReturnValue(undefined),
        });
    });

    afterEach(() => {
        delete process.env.ENTRA_AUTHORIZED_TENANT_IDS;
        global.window = originalWindow;
        process.env = originalEnvironment;
    });

    test.each([
        ["production", {}],
        ["development", { WEBSITE_SITE_NAME: "concierge-hosted-dev" }],
        ["development", { WEBSITE_INSTANCE_ID: "hosted-instance" }],
    ])(
        "%s hosted authentication ignores a local cookie",
        async (mode, hosting) => {
            process.env.NODE_ENV = mode;
            Object.assign(process.env, hosting);
            const tenantId = "11111111-1111-4111-8111-111111111111";
            process.env.ENTRA_AUTHORIZED_TENANT_IDS = tenantId;
            headers.mockReturnValue(
                new Map([
                    ["X-MS-CLIENT-PRINCIPAL-ID", "verified-user"],
                    ["X-MS-CLIENT-PRINCIPAL-NAME", "verified@example.test"],
                    [
                        "X-MS-CLIENT-PRINCIPAL",
                        encodePrincipal([{ typ: "tid", val: tenantId }]),
                    ],
                ]),
            );
            for (const name of ["verified", "cookie"])
                await User.create({
                    userId: `${name}-user`,
                    username: `${name}@example.test`,
                    name,
                    contextId: `${name}-context`,
                    contextKey: `${name}-key`,
                    personalEntityId: `${name}-entity`,
                });
            cookies.mockReturnValue({
                get: () => ({
                    value: JSON.stringify({
                        expires_at: Math.floor(Date.now() / 1000) + 3600,
                        user: {
                            id: "cookie-user",
                            email: "cookie@example.test",
                            name: "cookie",
                        },
                    }),
                }),
            });
            const user = await getCurrentUser(false);
            expect(user.userId).toBe("verified-user");
            expect(user.username).toBe("verified@example.test");
            expect(await User.countDocuments({})).toBe(2);
            expect(
                (await User.findOne({ username: "cookie@example.test" }))
                    .userId,
            ).toBe("cookie-user");
        },
    );

    test("a local cookie cannot bypass production tenant validation", async () => {
        process.env.NODE_ENV = "production";
        process.env.ENTRA_AUTHORIZED_TENANT_IDS =
            "11111111-1111-4111-8111-111111111111";
        headers.mockReturnValue(new Map());
        cookies.mockReturnValue({
            get: () => ({
                value: JSON.stringify({
                    user: {
                        id: "cookie-user",
                        email: "cookie@example.test",
                        name: "cookie",
                    },
                }),
            }),
        });
        await expect(getCurrentUser(false)).rejects.toThrow(
            "Unauthorized tenant",
        );
        expect(await User.countDocuments({})).toBe(0);
    });

    test("claims provisioning so concurrent first-run requests only create one personal entity", async () => {
        await User.create({
            userId: "user-1",
            username: "user-1@example.com",
            name: "User One",
            contextId: "context-1",
            contextKey: "context-key-1",
            aiMemorySelfModify: true,
            aiName: "Concierge",
            agentModel: "test-model",
        });

        const deferred = createDeferred();
        const query = jest.fn().mockImplementation(async () => {
            await deferred.promise;
            return {
                data: {
                    sys_entity_upsert_personal: {
                        result: JSON.stringify({ id: "entity-123" }),
                    },
                },
            };
        });

        getClient.mockReturnValue({ query });

        const firstRequest = getCurrentUser(false);

        await waitForExpectation(() => {
            expect(query).toHaveBeenCalledTimes(1);
        });

        expect(query).toHaveBeenCalledWith(
            expect.objectContaining({
                variables: {
                    userId: "context-1",
                    name: "Concierge",
                },
            }),
        );

        const secondRequest = getCurrentUser(false);

        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(query).toHaveBeenCalledTimes(1);

        deferred.resolve();

        const [firstUser, secondUser] = await Promise.all([
            firstRequest,
            secondRequest,
        ]);

        expect(firstUser.personalEntityId).toBe("entity-123");
        expect(secondUser.personalEntityId).toBe("entity-123");

        const storedUser = await User.findOne({ userId: "user-1" }).lean();
        expect(storedUser.personalEntityId).toBe("entity-123");
        expect(storedUser.personalEntityProvisioningAt).toBeUndefined();
        expect(storedUser.homeLegacyDigestsMigrated).toBeUndefined();
    });

    test("concurrent first-login requests create exactly one user record", async () => {
        const query = jest.fn().mockResolvedValue({
            data: {
                sys_entity_upsert_personal: {
                    result: JSON.stringify({ id: "entity-456" }),
                },
            },
        });
        getClient.mockReturnValue({ query });

        headers.mockReturnValue(
            new Map([
                ["X-MS-CLIENT-PRINCIPAL-ID", "new-user-1"],
                ["X-MS-CLIENT-PRINCIPAL-NAME", "new-user-1@example.com"],
            ]),
        );

        // Fire 5 concurrent requests for a user that doesn't exist yet
        const results = await Promise.all(
            Array.from({ length: 5 }, () => getCurrentUser(false)),
        );

        // All should return a valid user
        for (const user of results) {
            expect(user.userId).toBe("new-user-1");
            expect(user.contextId).toBeTruthy();
            expect(user.homeLegacyDigestsMigrated).toBe(true);
        }

        // All should share the same contextId (same record)
        const contextIds = new Set(results.map((u) => u.contextId));
        expect(contextIds.size).toBe(1);

        // Exactly one user record in the database
        const userCount = await User.countDocuments({ userId: "new-user-1" });
        expect(userCount).toBe(1);

        expect(query).toHaveBeenCalledWith(
            expect.objectContaining({
                variables: expect.objectContaining({
                    userId: expect.any(String),
                    name: "Concierge",
                }),
            }),
        );
    });

    test("uses tenant id for Entra authorization and preferred_username for username", async () => {
        process.env.ENTRA_AUTHORIZED_TENANT_IDS =
            "11111111-1111-4111-8111-111111111111";

        const userId = "33333333-3333-4333-8333-333333333333";
        const username = "user@example.test";
        const tenantId = "11111111-1111-4111-8111-111111111111";

        headers.mockReturnValue(
            new Map([
                ["X-MS-CLIENT-PRINCIPAL-ID", userId],
                ["X-MS-CLIENT-PRINCIPAL-NAME", userId],
                [
                    "X-MS-CLIENT-PRINCIPAL",
                    encodePrincipal([
                        {
                            typ: "preferred_username",
                            val: username,
                        },
                        {
                            typ: "tid",
                            val: tenantId,
                        },
                    ]),
                ],
            ]),
        );

        const query = jest.fn().mockResolvedValue({
            data: {
                sys_entity_upsert_personal: {
                    result: JSON.stringify({ id: "entity-789" }),
                },
            },
        });
        getClient.mockReturnValue({ query });

        const user = await getCurrentUser(false);

        expect(user.userId).toBe(userId);
        expect(user.username).toBe(username);

        const storedUser = await User.findOne({ userId }).lean();
        expect(storedUser.username).toBe(username);
    });

    test("stores the Entra display name for a new user", async () => {
        headers.mockReturnValue(
            new Map([
                ["X-MS-CLIENT-PRINCIPAL-ID", "named-user-1"],
                ["X-MS-CLIENT-PRINCIPAL-NAME", "named@example.test"],
                [
                    "X-MS-CLIENT-PRINCIPAL",
                    encodePrincipal([{ typ: "name", val: "Named User" }]),
                ],
            ]),
        );
        getClient.mockReturnValue({
            query: jest.fn().mockResolvedValue({
                data: {
                    sys_entity_upsert_personal: {
                        result: JSON.stringify({ id: "entity-named" }),
                    },
                },
            }),
        });

        const user = await getCurrentUser(false);

        expect(user.name).toBe("Named User");
        const storedUser = await User.findOne({
            userId: "named-user-1",
        }).lean();
        expect(storedUser.name).toBe("Named User");
    });

    test("upgrades an email-only stored name from the Entra display name", async () => {
        await User.create({
            userId: "user-1",
            username: "user-1@example.com",
            name: "USER-1@example.com",
            contextId: "context-1",
            contextKey: "context-key-1",
            personalEntityId: "entity-existing",
            aiMemorySelfModify: true,
            aiName: "Concierge",
            agentModel: "test-model",
        });
        headers.mockReturnValue(
            new Map([
                ["X-MS-CLIENT-PRINCIPAL-ID", "user-1"],
                ["X-MS-CLIENT-PRINCIPAL-NAME", "user-1@example.com"],
                [
                    "X-MS-CLIENT-PRINCIPAL",
                    encodePrincipal([{ typ: "name", val: "User One" }]),
                ],
            ]),
        );

        const user = await getCurrentUser(false);

        expect(user.name).toBe("User One");
        const storedUser = await User.findOne({ userId: "user-1" }).lean();
        expect(storedUser.name).toBe("User One");
    });

    test("refreshes stale lastActiveAt without saving the whole user document", async () => {
        const staleLastActiveAt = new Date(Date.now() - 31 * 60 * 1000);

        await User.create({
            userId: "user-1",
            username: "user-1@example.com",
            name: "User One",
            contextId: "context-1",
            contextKey: "context-key-1",
            personalEntityId: "entity-existing",
            aiMemorySelfModify: true,
            aiName: "Concierge",
            agentModel: "test-model",
            lastActiveAt: staleLastActiveAt,
        });

        const saveSpy = jest.spyOn(User.prototype, "save");

        try {
            const user = await getCurrentUser(false);

            expect(saveSpy).not.toHaveBeenCalled();
            expect(user.lastActiveAt.getTime()).toBeGreaterThan(
                staleLastActiveAt.getTime(),
            );

            const storedUser = await User.findOne({ userId: "user-1" }).lean();
            expect(storedUser.lastActiveAt.getTime()).toBeGreaterThan(
                staleLastActiveAt.getTime(),
            );
        } finally {
            saveSpy.mockRestore();
        }
    });

    test("initializes missing identifiers despite invalid legacy uploads, preserving the uploads", async () => {
        const legacy = {
            _id: new mongoose.Types.ObjectId(),
            userId: "user-1",
            username: "user-1@example.com",
            name: "User One",
            personalEntityId: "existing-entity",
            uploadedDocs: [{ docId: "legacy-file", filename: "legacy.pdf" }],
        };
        await User.collection.insertOne(legacy);
        const user = await getCurrentUser(false);
        const stored = await User.collection.findOne({ _id: legacy._id });

        expect(user.contextId).toBe(stored.contextId);
        expect(user.contextId).toMatch(/^[a-f0-9-]{36}$/);
        expect(user.contextKey).toBe(stored.contextKey);
        expect(user.contextKey).toMatch(/^[a-f0-9]{64}$/);
        expect(stored.uploadedDocs).toEqual(legacy.uploadedDocs);
        expect(
            user.validateSync().errors["uploadedDocs.0.chatId"],
        ).toBeDefined();
    });

    test.each([undefined, null, ""])(
        "concurrent requests agree on persisted identifiers when the old value is %s",
        async (missing) => {
            const legacy = {
                _id: new mongoose.Types.ObjectId(),
                userId: "user-1",
                username: "user-1@example.com",
                name: "User One",
                ...(missing === undefined
                    ? {}
                    : { contextId: missing, contextKey: missing }),
            };
            await User.collection.insertOne(legacy);
            const copies = await Promise.all(
                Array.from({ length: 5 }, () => User.findById(legacy._id)),
            );
            const results = await Promise.all(
                copies.map(initializeUserContext),
            );
            const stored = await User.collection.findOne({ _id: legacy._id });
            for (const result of results) {
                expect(result.contextId).toBe(stored.contextId);
                expect(result.contextKey).toBe(stored.contextKey);
            }
        },
    );

    test("does not return an unpersisted key when initialization fails", async () => {
        await User.collection.insertOne({
            userId: "user-1",
            username: "user-1@example.com",
            name: "User One",
            contextId: "existing-context",
        });
        const user = await User.findOne({ userId: "user-1" });
        const write = jest
            .spyOn(User, "findOneAndUpdate")
            .mockRejectedValueOnce(new Error("Database unavailable"));
        try {
            await expect(initializeUserContext(user)).rejects.toBeInstanceOf(
                UserBootstrapError,
            );
            expect(user.contextKey).toBeUndefined();
            expect(
                (await User.collection.findOne({ _id: user._id })).contextKey,
            ).toBeUndefined();
        } finally {
            write.mockRestore();
        }
    });

    test("concurrent first-login requests create only one User document even without a secondary userId index", async () => {
        getClient.mockReturnValue({
            query: jest.fn().mockResolvedValue({
                data: {
                    sys_entity_upsert_personal: {
                        result: JSON.stringify({ id: "personal-entity-1" }),
                    },
                },
            }),
        });
        const results = await Promise.all(
            Array.from({ length: 6 }, () => getCurrentUser(true)),
        );
        const docs = await User.collection.find({ userId: "user-1" }).toArray();
        expect(docs).toHaveLength(1);
        for (const result of results) {
            expect(String(result._id)).toBe(String(docs[0]._id));
        }
    });
});
