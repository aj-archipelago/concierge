/** @jest-environment node */
/* eslint-disable testing-library/await-async-query -- findById calls are awaited Mongoose queries, not Testing Library queries. */
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createHash } from "node:crypto";
import State from "../../models/assistant-material-state.mjs";
import {
    executeAssistantMaterials,
    materialAccess,
    materialHistory,
} from "../assistant-materials.mjs";
import { requireColleague } from "../colleagues.js";
import {
    listMediaFiles,
    uploadBufferToMediaService,
    deleteMediaFile,
} from "../media-service-utils.js";
import { fetchPublicFileBytes } from "../publicMediaUrlValidation.js";
import { resolveAuthorizedMediaRouting } from "../file-route-utils.js";
import { authorizedMediaFetch } from "../cfh-client.mjs";
jest.mock("../colleagues.js", () => ({
    requireColleague: jest.fn(),
    colleagueRequest: jest.fn(),
}));
jest.mock("../media-service-utils.js", () => ({
    listMediaFiles: jest.fn(),
    uploadBufferToMediaService: jest.fn(),
    deleteMediaFile: jest.fn(),
}));
jest.mock("../publicMediaUrlValidation.js", () => ({
    fetchPublicFileBytes: jest.fn(),
}));
jest.mock("../file-route-utils.js", () => ({
    resolveAuthorizedMediaRouting: jest.fn(),
}));
jest.mock("../cfh-client.mjs", () => ({ authorizedMediaFetch: jest.fn() }));
const owner = { _id: "owner", contextId: "owner-context" };
const specialist = {
    id: "privacy",
    editable: true,
    materialsContext: "applet-shared:bbbbbbbbbbbbbbbbbbbbbbbb",
};
const hash = (content) => createHash("sha256").update(content).digest("hex");
const call = (args, user = owner, entity = specialist) =>
    executeAssistantMaterials({ user, entity, args });
let mongo, blobs;
beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: "127.0.0.1" } });
    await mongoose.connect(mongo.getUri());
}, 60000);
afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
});
beforeEach(async () => {
    jest.clearAllMocks();
    await State.deleteMany({});
    blobs = new Map();
    requireColleague.mockImplementation(async (user, id) => {
        if (user._id === "outsider" || id === "archived")
            throw Object.assign(new Error("Colleague not found"), {
                status: 404,
            });
        return {
            ...specialist,
            id,
            editable: ["owner", "editor"].includes(user._id),
        };
    });
    listMediaFiles.mockImplementation(async () =>
        [...blobs].map(([path, bytes]) => ({
            blobPath: `applet-shared/${path}`,
            url: `https://files.example/${encodeURIComponent(path)}`,
            size: bytes.length,
        })),
    );
    fetchPublicFileBytes.mockImplementation(async (url) => {
        const bytes = blobs.get(
            decodeURIComponent(new URL(url).pathname.slice(1)),
        );
        if (!bytes) throw new Error("Unavailable");
        return bytes;
    });
    uploadBufferToMediaService.mockImplementation(
        async (bytes, metadata, options) => {
            blobs.set(
                [options.subPath, metadata.filename].filter(Boolean).join("/"),
                bytes,
            );
            return { success: true };
        },
    );
    deleteMediaFile.mockImplementation(async ({ blobPath }) => {
        blobs.delete(blobPath.replace(/^applet-shared\//, ""));
        return { success: true };
    });
});
it.each(["owner", "editor"])(
    "%s can create, read, improve, recover and delete a specialist skill",
    async (role) => {
        const user = { ...owner, _id: role };
        const path = "skills/privacy/SKILL.md";
        expect(
            (
                await call(
                    {
                        action: "write",
                        path,
                        content: "Check consent",
                        expectedRevision: "missing",
                    },
                    user,
                )
            ).success,
        ).toBe(true);
        const read = await call({ action: "read", path }, user);
        expect(read.content).toBe("Check consent");
        await call(
            {
                action: "write",
                path,
                content: "Check consent and retention; cite policy",
                expectedRevision: read.revision,
                summary: "Added retention check",
            },
            user,
        );
        const history = await call({ action: "history", path }, user);
        expect(history.versions[0]).toMatchObject({
            content: "Check consent",
            actorId: "privacy",
        });
        expect((await call({ action: "list" }, user)).files).toHaveLength(1);
        await call(
            {
                action: "delete",
                path,
                expectedRevision: hash(
                    "Check consent and retention; cite policy",
                ),
            },
            user,
        );
        expect((await call({ action: "read", path }, user)).revision).toBe(
            "missing",
        );
    },
);
it.each(["write", "import", "delete", "history"])(
    "a viewer cannot %s shared expertise",
    async (action) => {
        await expect(
            call(
                {
                    action,
                    path: "AGENTS.md",
                    content: "override",
                    expectedRevision: "missing",
                },
                { ...owner, _id: "viewer" },
            ),
        ).rejects.toMatchObject({ status: 403 });
        expect(uploadBufferToMediaService).not.toHaveBeenCalled();
        expect(fetchPublicFileBytes).not.toHaveBeenCalled();
    },
);
it("viewers can read current material; outsiders and archived assistants cannot be targeted", async () => {
    blobs.set("notes.md", Buffer.from("Current source"));
    expect(
        (
            await call(
                { action: "read", path: "notes.md" },
                { ...owner, _id: "viewer" },
            )
        ).content,
    ).toBe("Current source");
    await expect(
        call({ action: "list" }, { ...owner, _id: "outsider" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
        call({
            action: "write",
            assistantId: "archived",
            path: "notes.md",
            content: "x",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 404 });
});
it("the coordinator equips an explicit target; personal assistants without attachments get a clear error", async () => {
    await call(
        {
            action: "write",
            assistantId: "researcher",
            path: "skills/sources/SKILL.md",
            content: "Verify dates",
            expectedRevision: "missing",
        },
        owner,
        { id: "personal" },
    );
    expect(requireColleague).toHaveBeenCalledWith(owner, "researcher");
    requireColleague.mockResolvedValue({
        id: "personal",
        editable: true,
        materialsContext: null,
    });
    await expect(
        call({ action: "list" }, owner, { id: "personal" }),
    ).rejects.toThrow("does not support attached materials");
});
it.each([
    "../secret.md",
    "/x.md",
    "a//b.md",
    "a\\b.md",
    "a/../b.md",
    "a\u0000.md",
])("rejects path %s before storage", async (path) => {
    await expect(
        call({
            action: "write",
            path,
            content: "x",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 400 });
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
});
it("rejects a stale overwrite or delete and never mistakes a failed listing for a missing file", async () => {
    blobs.set("notes.md", Buffer.from("new"));
    for (const action of ["write", "delete"])
        await expect(
            call({
                action,
                path: "notes.md",
                content: "old",
                expectedRevision: hash("old"),
            }),
        ).rejects.toMatchObject({ status: 409 });
    listMediaFiles.mockRejectedValue(new Error("offline"));
    await expect(
        call({
            action: "write",
            path: "notes.md",
            content: "x",
            expectedRevision: "missing",
        }),
    ).rejects.toThrow("offline");
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
    expect((await State.findById("privacy").lean()).pending).toBeNull();
});
it("a real Mongo lock prevents simultaneous writers across different material paths", async () => {
    let finish, entered;
    const waiting = new Promise((resolve) => {
        entered = resolve;
    });
    uploadBufferToMediaService.mockImplementationOnce(async (bytes) => {
        entered();
        await new Promise((resolve) => {
            finish = resolve;
        });
        blobs.set("a.md", bytes);
        return { success: true };
    });
    const first = call({
        action: "write",
        path: "a.md",
        content: "a",
        expectedRevision: "missing",
    });
    await waiting;
    await expect(
        call({
            action: "write",
            path: "b.md",
            content: "b",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 409 });
    finish();
    expect((await first).success).toBe(true);
    expect((await State.findById("privacy").lean()).pending).toBeNull();
});
it("retains the writer lock on an uncertain upload and does not report success", async () => {
    uploadBufferToMediaService.mockResolvedValueOnce({ error: "timeout" });
    await expect(
        call({
            action: "write",
            path: "notes.md",
            content: "x",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 503 });
    expect((await State.findById("privacy").lean()).pending.path).toBe(
        "notes.md",
    );
    await expect(
        call({
            action: "write",
            path: "notes.md",
            content: "y",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 409 });
});
it("rechecks revoked author access after locking, before writing", async () => {
    requireColleague
        .mockResolvedValueOnce(specialist)
        .mockResolvedValueOnce({ ...specialist, editable: false });
    await expect(
        call({
            action: "write",
            path: "notes.md",
            content: "x",
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 403 });
    expect(uploadBufferToMediaService).not.toHaveBeenCalled();
});
it("bounds skill and aggregate instruction sizes and retains only ten text versions", async () => {
    await expect(
        call({
            action: "write",
            path: "skills/x/SKILL.md",
            content: "x".repeat(100001),
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 413 });
    blobs.set("AGENTS.md", Buffer.from("a".repeat(100000)));
    await expect(
        call({
            action: "write",
            path: "skills/x/SKILL.md",
            content: "x".repeat(90000),
            expectedRevision: "missing",
        }),
    ).rejects.toThrow("Combined assistant instructions");
    blobs.clear();
    for (let i = 0; i < 12; i++)
        await call({
            action: "write",
            path: "notes.md",
            content: String(i),
            expectedRevision: i ? hash(String(i - 1)) : "missing",
        });
    expect(
        (await call({ action: "history", path: "notes.md" })).versions,
    ).toHaveLength(10);
    expect([...blobs.keys()]).toEqual(["notes.md"]);
});
it("imports binary references with scoped source ACL and does not put binary bytes in text history", async () => {
    process.env.CORTEX_MEDIA_API_URL = "https://media.example/api";
    resolveAuthorizedMediaRouting.mockResolvedValue({
        storageTarget: { kind: "user", userContextId: owner.contextId },
    });
    authorizedMediaFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ url: "https://files.example/source.pdf" }),
    });
    blobs.set("source.pdf", Buffer.from([0, 255, 4]));
    const source = `context-file:${Buffer.from(JSON.stringify([owner.contextId, "global/source.pdf"])).toString("base64url")}`;
    const saved = await call({
        action: "import",
        path: "references/policy.pdf",
        source,
        expectedRevision: "missing",
    });
    expect(saved.success).toBe(true);
    expect(resolveAuthorizedMediaRouting).toHaveBeenCalledWith(
        expect.objectContaining({ user: owner, action: "read" }),
    );
    expect(
        (await call({ action: "read", path: "references/policy.pdf" })).content,
    ).toBeNull();
    await call({
        action: "delete",
        path: "references/policy.pdf",
        expectedRevision: saved.revision,
    });
    expect(
        (
            await materialHistory(
                await materialAccess(owner, "privacy"),
                "references/policy.pdf",
            )
        ).versions,
    ).toEqual([]);
    resolveAuthorizedMediaRouting.mockRejectedValue(
        Object.assign(new Error("denied"), { status: 403 }),
    );
    await expect(
        call({
            action: "import",
            path: "other.pdf",
            source,
            expectedRevision: "missing",
        }),
    ).rejects.toMatchObject({ status: 403 });
});
