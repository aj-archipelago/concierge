/** @jest-environment node */
import React from "react";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import {
    HydrationBoundary,
    QueryClient,
    QueryObserver,
    hydrate,
} from "@tanstack/react-query";
import RootLayout from "../../../layout";
import { GET } from "./route";
import { getCurrentUser } from "../../utils/auth";
import User from "../../models/user.mjs";
import App from "../../models/app";
import { SIDEBAR_APPS_SCHEMA_VERSION } from "./sidebar-apps";
import { ensureBuiltInNativeApps } from "../../apps/native-apps";
import { publicUser } from "../../utils/public-user";

const mockQueryClients = [];
jest.mock("@tanstack/react-query", () => {
    const actual = jest.requireActual("@tanstack/react-query");
    return {
        ...actual,
        QueryClient: class extends actual.QueryClient {
            constructor(...args) {
                super(...args);
                mockQueryClients.push(this);
            }
        },
    };
});

jest.mock("../../utils/auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../chats/_lib", () => ({
    getRecentChatsOfCurrentUser: jest.fn().mockResolvedValue([]),
}));
jest.mock("../../../../config", () => ({
    global: { getPublicGraphQLEndpoint: (url) => url },
}));
jest.mock("../../../../src/App", () => () => null);
jest.mock("../../../providers", () => () => null);
jest.mock("next/font/google", () => ({ Inter: () => ({ className: "font" }) }));
jest.mock("next/headers", () => ({
    cookies: async () => ({ get: () => undefined }),
    headers: async () =>
        new Map([
            ["x-forwarded-host", "concierge.example.test"],
            ["x-forwarded-proto", "https"],
        ]),
}));
jest.mock("../../utils/transcribe-model-options", () => ({
    getTranscribeAlternateModelOption: () => null,
    getTranscribeDefaultModelOption: () => null,
    isMaiTranscribeEnabled: () => false,
    isGemini35TranscribeEnabled: () => false,
    isScribeV2TranscribeEnabled: () => false,
    isXaiTranscribeDefaultEnabled: () => false,
    isXaiTranscribeEnabled: () => false,
}));
jest.mock("../../utils/realtime-audio", () => ({
    getRealtimeAudioPublicConfig: () => ({}),
}));
jest.mock("../../apps/native-apps", () => ({
    CORE_SIDEBAR_NATIVE_APP_SLUGS: ["home"],
    DEFAULT_NATIVE_APP_SLUGS: ["home", "video"],
    ensureBuiltInNativeApps: jest.fn(),
}));

function findHydrationState(node) {
    if (node?.type === HydrationBoundary) return node.props.state;
    return React.Children.toArray(node?.props?.children)
        .map(findHydrationState)
        .find(Boolean);
}

async function startupState() {
    // Execute the real layout's deployed startup branch, then cross the JSON
    // boundary used by Next before hydrating the browser query cache.
    const layout = await RootLayout({ children: null });
    return JSON.parse(JSON.stringify(findHydrationState(layout)));
}

describe("deployed sidebar startup", () => {
    let mongo;
    let nativeApps;
    const userId = new mongoose.Types.ObjectId();
    const originalWindow = global.window;
    const originalReact = global.React;

    beforeAll(async () => {
        global.window = undefined;
        global.React = React;
        mongo = await MongoMemoryServer.create({
            instance: { ip: "127.0.0.1" },
        });
        await mongoose.connect(mongo.getUri());
    });
    afterAll(async () => {
        await mongoose.disconnect();
        await mongo.stop();
        global.window = originalWindow;
        global.React = originalReact;
    });
    afterEach(() => {
        // The shared Jest setup installs window, so QueryClient schedules
        // browser garbage-collection timers even for this server-layout test.
        for (const client of mockQueryClients.splice(0)) client.clear();
    });
    beforeEach(async () => {
        jest.clearAllMocks();
        await User.deleteMany({});
        await App.deleteMany({});
        nativeApps = await App.create([
            { name: "Home", slug: "home", type: "native" },
            { name: "Transcribe", slug: "video", type: "native" },
        ]);
        ensureBuiltInNativeApps.mockResolvedValue(nativeApps);
        await User.collection.insertOne({
            _id: userId,
            userId: "startup-user",
            username: "startup@example.test",
            name: "Startup User",
            contextId: "existing-context",
            contextKey: "existing-key",
            personalEntityId: "existing-entity",
            previousContextKey: "private-old-key",
            apps: [
                {
                    _id: new mongoose.Types.ObjectId(),
                    appId: nativeApps[1]._id,
                    order: 0,
                    addedAt: new Date("2026-10-01T12:00:00Z"),
                },
            ],
            sidebarAppsVersion: SIDEBAR_APPS_SCHEMA_VERSION,
        });
        getCurrentUser.mockImplementation(async (convertToJson = true) => {
            const user = await User.findById(userId);
            return convertToJson ? publicUser(user) : user;
        });
    });

    test("first load hydrates complete installed apps without needing an API refetch", async () => {
        const before = await User.collection.findOne({ _id: userId });
        const state = await startupState();
        const client = new QueryClient({
            defaultOptions: { queries: { gcTime: Infinity } },
        });
        hydrate(client, state);
        const apiFetch = jest.fn(async () => (await GET()).json());
        const observer = new QueryObserver(client, {
            queryKey: ["currentUser"],
            queryFn: apiFetch,
            staleTime: Infinity,
        });
        const unsubscribe = observer.subscribe(() => {});
        try {
            const user = observer.getCurrentResult().data;
            expect(user.apps[0].appId).toMatchObject({
                _id: String(nativeApps[1]._id),
                name: "Transcribe",
                slug: "video",
            });
            expect(user).not.toHaveProperty("previousContextKey");
            expect(apiFetch).not.toHaveBeenCalled();
            expect(user).toEqual(await (await GET()).json());
            expect(await User.collection.findOne({ _id: userId })).toEqual(
                before,
            );
        } finally {
            unsubscribe();
            client.clear();
        }
    });

    test("first load initializes an unversioned sidebar before hydration", async () => {
        await User.collection.updateOne(
            { _id: userId },
            {
                $set: { apps: [], sidebarAppsVersion: 0 },
            },
        );
        const state = await startupState();
        expect(
            state.queries[0].state.data.apps.map((entry) => entry.appId.slug),
        ).toEqual(["home", "video"]);
        expect(
            (await User.collection.findOne({ _id: userId })).sidebarAppsVersion,
        ).toBe(SIDEBAR_APPS_SCHEMA_VERSION);
    });

    test("keeps an intentionally empty sidebar empty on first load", async () => {
        await User.collection.updateOne(
            { _id: userId },
            { $set: { apps: [] } },
        );
        const state = await startupState();
        expect(state.queries[0].state.data.apps).toEqual([]);
        expect(ensureBuiltInNativeApps).not.toHaveBeenCalled();
    });

    test("failed initialization leaves no successful cache entry and the API can retry", async () => {
        await User.collection.updateOne(
            { _id: userId },
            {
                $set: { apps: [], sidebarAppsVersion: 0 },
            },
        );
        ensureBuiltInNativeApps.mockRejectedValueOnce(
            new Error("Temporary catalog outage"),
        );
        const state = await startupState();
        expect(state.queries).toEqual([]);
        const response = await GET();
        expect(response.status).toBe(200);
        expect((await response.json()).apps[1].appId.slug).toBe("video");
    });
});
