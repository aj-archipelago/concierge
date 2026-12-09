/** @jest-environment node */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "../../models/user.mjs";
import App from "../../models/app";
import { getCurrentUser } from "../../utils/auth";
import { initializeUserContext } from "../../utils/user-bootstrap.mjs";
import { ensureBuiltInNativeApps } from "../../apps/native-apps";
import { GET, PUT } from "./route";
import { reconcileUserApps, SIDEBAR_APPS_SCHEMA_VERSION } from "./sidebar-apps";

jest.mock("../../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../apps/native-apps", () => ({
    CORE_SIDEBAR_NATIVE_APP_SLUGS: ["home", "files", "chat", "automations"],
    DEFAULT_NATIVE_APP_SLUGS: [
        "home",
        "files",
        "chat",
        "automations",
        "translate",
        "video",
        "write",
        "workspaces",
        "media",
        "jira",
    ],
    ensureBuiltInNativeApps: jest.fn(),
}));

const slugs = [
    "home",
    "files",
    "chat",
    "automations",
    "translate",
    "video",
    "write",
    "workspaces",
    "media",
    "jira",
];
const userId = new mongoose.Types.ObjectId();
const legacyUploads = [
    {
        _id: new mongoose.Types.ObjectId(),
        docId: "legacy-file-1",
        filename: "legacy.pdf",
    },
    {
        _id: new mongoose.Types.ObjectId(),
        docId: "legacy-file-2",
        filename: "notes.pdf",
    },
];
let nativeApps;
let mongo;
let originalWindow;
const appId = (slug) => nativeApps.find((app) => app.slug === slug)._id;

async function seedUser(fields = {}) {
    await User.collection.insertOne({
        _id: userId,
        userId: "legacy-user",
        username: "legacy@example.test",
        name: "Legacy User",
        contextId: "existing-context",
        personalEntityId: "existing-entity",
        uploadedDocs: legacyUploads,
        ...fields,
    });
    return User.findById(userId);
}
const current = () => User.collection.findOne({ _id: userId });
const request = (apps) => ({ json: async () => ({ apps }) });

describe("workspace bootstrap recovery", () => {
    beforeAll(async () => {
        originalWindow = global.window;
        global.window = undefined;
        mongo = await MongoMemoryServer.create({
            instance: { ip: "127.0.0.1" },
        });
        await mongoose.connect(mongo.getUri());
    });
    afterAll(async () => {
        await mongoose.disconnect();
        await mongo.stop();
        global.window = originalWindow;
    });
    beforeEach(async () => {
        jest.clearAllMocks();
        await User.deleteMany({});
        await App.deleteMany({});
        nativeApps = await App.create(
            slugs.map((slug) => ({ name: slug, slug, type: "native" })),
        );
        ensureBuiltInNativeApps.mockResolvedValue(nativeApps);
        getCurrentUser.mockImplementation(async () =>
            initializeUserContext(await User.findById(userId)),
        );
    });
    afterEach(() => jest.restoreAllMocks());

    test("GET recovers the reported legacy account without changing its upload records", async () => {
        await seedUser();
        const response = await GET();
        const body = await response.json();
        const stored = await current();
        expect(response.status).toBe(200);
        expect(body.contextKey).toBe(stored.contextKey);
        expect(body.contextKey).toMatch(/^[a-f0-9]{64}$/);
        expect(body.apps.map((entry) => entry.appId.slug)).toEqual(slugs);
        expect(stored.sidebarAppsVersion).toBe(SIDEBAR_APPS_SCHEMA_VERSION);
        expect(stored.uploadedDocs).toEqual(legacyUploads);
        expect(stored.contextId).toBe("existing-context");
        expect(stored.personalEntityId).toBe("existing-entity");
    });

    test("prepends core apps once, preserving legacy entries without hydration defaults", async () => {
        const custom = await App.create({
            name: "Custom",
            slug: "custom",
            type: "applet",
        });
        const user = await seedUser({
            apps: [
                { appId: appId("translate"), order: 0 },
                { appId: custom._id, order: 1 },
                { appId: appId("media"), order: 2 },
            ],
        });
        await expect(reconcileUserApps(user)).resolves.toBe(true);
        expect(user.apps.map((entry) => String(entry.appId))).toEqual([
            ...["home", "files", "chat", "automations", "translate"].map(
                (slug) => String(appId(slug)),
            ),
            String(custom._id),
            String(appId("media")),
        ]);
        expect(user.apps.map((entry) => entry.order)).toEqual([
            0, 1, 2, 3, 4, 5, 6,
        ]);
        await expect(reconcileUserApps(user)).resolves.toBe(false);
        expect((await current()).uploadedDocs).toEqual(legacyUploads);
    });

    test.each([{ apps: null }, { apps: [] }])(
        "initializes an unversioned empty sidebar (%s)",
        async ({ apps }) => {
            const user = await seedUser({ apps });
            await reconcileUserApps(user);
            expect(user.apps).toHaveLength(slugs.length);
            expect((await current()).sidebarAppsVersion).toBe(
                SIDEBAR_APPS_SCHEMA_VERSION,
            );
        },
    );

    test("preserves a deliberately empty, initialized sidebar", async () => {
        const user = await seedUser({
            apps: [],
            sidebarAppsVersion: SIDEBAR_APPS_SCHEMA_VERSION,
        });
        await expect(reconcileUserApps(user)).resolves.toBe(false);
        expect(ensureBuiltInNativeApps).not.toHaveBeenCalled();
        expect((await current()).apps).toEqual([]);
    });

    test("concurrent GETs persist one key and one sidebar without duplicating apps", async () => {
        await seedUser();
        const responses = await Promise.all(
            Array.from({ length: 5 }, () => GET()),
        );
        const bodies = await Promise.all(
            responses.map((response) => response.json()),
        );
        const stored = await current();
        expect(responses.map((response) => response.status)).toEqual([
            200, 200, 200, 200, 200,
        ]);
        expect(new Set(bodies.map((body) => body.contextKey))).toEqual(
            new Set([stored.contextKey]),
        );
        expect(stored.apps).toHaveLength(slugs.length);
        expect(
            new Set(stored.apps.map((entry) => String(entry.appId))).size,
        ).toBe(slugs.length);
        expect(stored.uploadedDocs).toEqual(legacyUploads);
    });

    test("honors a sidebar edit that wins the race with setup", async () => {
        const user = await seedUser({ apps: [] });
        const original = User.collection.updateOne.bind(User.collection);
        jest.spyOn(User.collection, "updateOne").mockImplementationOnce(
            async (filter, update) => {
                await original(
                    { _id: userId },
                    {
                        $set: {
                            apps: [],
                            sidebarAppsVersion: SIDEBAR_APPS_SCHEMA_VERSION,
                        },
                    },
                );
                return original(filter, update);
            },
        );
        await expect(reconcileUserApps(user)).resolves.toBe(false);
        expect(user.apps).toHaveLength(0);
        expect((await current()).apps).toEqual([]);
    });

    test("recomputes setup when an unversioned app list changes concurrently", async () => {
        const user = await seedUser({ apps: [] });
        const original = User.collection.updateOne.bind(User.collection);
        jest.spyOn(User.collection, "updateOne").mockImplementationOnce(
            async (filter, update) => {
                await original(
                    { _id: userId },
                    { $set: { apps: [{ appId: appId("media"), order: 0 }] } },
                );
                return original(filter, update);
            },
        );
        await reconcileUserApps(user);
        expect(user.apps.map((entry) => String(entry.appId))).toEqual(
            ["home", "files", "chat", "automations", "media"].map((slug) =>
                String(appId(slug)),
            ),
        );
    });

    test("bounds contention and leaves setup pending for an automatic request retry", async () => {
        await seedUser({ contextKey: "existing-key", apps: [] });
        const update = jest
            .spyOn(User.collection, "updateOne")
            .mockResolvedValue({ matchedCount: 0 });
        const response = await GET();
        expect(response.status).toBe(503);
        expect(response.headers.get("Retry-After")).toBe("1");
        expect(update).toHaveBeenCalledTimes(3);
        expect((await current()).sidebarAppsVersion).toBeUndefined();
        update.mockRestore();
        expect((await GET()).status).toBe(200);
    });

    test("temporary app lookup failures do not mark setup complete, and a retry recovers", async () => {
        await seedUser();
        ensureBuiltInNativeApps.mockRejectedValueOnce(
            new Error("Temporary database interruption"),
        );
        const response = await GET();
        expect(response.status).toBe(503);
        expect((await current()).sidebarAppsVersion).toBeUndefined();
        expect((await GET()).status).toBe(200);
    });

    test("does not return a successful placeholder user when the database is unavailable", async () => {
        getCurrentUser.mockResolvedValue({
            userId: "nodb",
            name: "No Database Connected",
        });
        expect((await GET()).status).toBe(503);
    });

    test("does not convert an authentication failure into a successful workspace", async () => {
        getCurrentUser.mockRejectedValue(new Error("Unauthorized tenant"));
        await expect(GET()).rejects.toThrow("Unauthorized tenant");
    });

    test("explicit sidebar changes validate only the intended fields and preserve legacy uploads", async () => {
        await seedUser({ apps: [{ appId: appId("home"), order: 0 }] });
        const response = await PUT(request([]));
        expect(response.status).toBe(200);
        expect((await response.json()).apps).toEqual([]);
        expect((await current()).sidebarAppsVersion).toBe(
            SIDEBAR_APPS_SCHEMA_VERSION,
        );
        expect((await current()).uploadedDocs).toEqual(legacyUploads);
        expect((await GET()).status).toBe(200);
        expect((await current()).apps).toEqual([]);
    });

    test("welcome dismissal persists without changing the sidebar or legacy uploads", async () => {
        const apps = [{ appId: appId("home"), order: 0 }];
        await seedUser({ apps });
        const response = await PUT({
            json: async () => ({ tasksWelcomeDismissed: true }),
        });
        expect(response.status).toBe(200);
        const stored = await current();
        expect(stored.tasksWelcomeDismissedAt).toBeInstanceOf(Date);
        expect((await response.json()).tasksWelcomeDismissedAt).toBe(
            stored.tasksWelcomeDismissedAt.toISOString(),
        );
        expect(stored.apps).toEqual(apps);
        expect(stored.uploadedDocs).toEqual(legacyUploads);
    });

    test("a sidebar edit preserves an existing welcome dismissal date", async () => {
        const dismissedAt = new Date("2026-10-01T12:00:00Z");
        await seedUser({ tasksWelcomeDismissedAt: dismissedAt });
        const response = await PUT({
            json: async () => ({ apps: [], tasksWelcomeDismissed: true }),
        });
        expect(response.status).toBe(200);
        const stored = await current();
        expect(stored.tasksWelcomeDismissedAt).toEqual(dismissedAt);
        expect(stored.apps).toEqual([]);
        expect(stored.uploadedDocs).toEqual(legacyUploads);
    });

    test("bootstrap and sidebar responses retain the public user field boundary", async () => {
        await seedUser({ personalEntityProvisioningAt: new Date() });
        for (const response of [await GET(), await PUT(request([]))]) {
            expect(response.status).toBe(200);
            expect(await response.json()).not.toHaveProperty(
                "personalEntityProvisioningAt",
            );
        }
    });

    test.each([
        { apps: [{ appId: "not-an-object-id", order: 0 }] },
        { apps: [{ appId: new mongoose.Types.ObjectId(), order: -1 }] },
    ])("rejects invalid new sidebar entries (%j)", async ({ apps }) => {
        await seedUser({ apps: [] });
        expect((await PUT(request(apps))).status).toBe(400);
        expect((await current()).apps).toEqual([]);
        expect((await current()).sidebarAppsVersion).toBeUndefined();
    });
});
