/** @jest-environment node */
import {
    executeGoogleDriveTool,
    executeGoogleOperation,
    validateGoogleOperation,
} from "../google-drive-tools.mjs";
import { createGoogleDriveClient } from "../google-drive-client.mjs";
import { withConnectorConnection } from "../connector-store.mjs";
import { googleAccessToken } from "../google-drive-oauth.mjs";
import Activity from "../../models/connector-activity.mjs";

jest.mock("../connector-store.mjs", () => ({
    ...jest.requireActual("../connector-store.mjs"),
    withConnectorConnection: jest.fn(),
    saveConnection: jest.fn(),
}));
jest.mock("../google-drive-oauth.mjs", () => ({
    GOOGLE_FILE_SCOPE: "https://www.googleapis.com/auth/drive.file",
    googleAccessToken: jest.fn(async () => "token"),
    googleDriveConfiguration: () => ({ searchEnabled: true }),
    publicGoogleConnection: () => ({ connected: true }),
}));
jest.mock("../google-drive-client.mjs", () => ({
    ...jest.requireActual("../google-drive-client.mjs"),
    createGoogleDriveClient: jest.fn(),
}));
jest.mock("../../models/connector-activity.mjs", () => ({
    __esModule: true,
    default: { findById: jest.fn(), create: jest.fn() },
}));
jest.mock("../../models/connector-connection.mjs", () => ({
    __esModule: true,
    default: {},
}));
jest.mock("../google-drive-upload.mjs", () => ({
    resolveGoogleUploadSource: jest.fn(),
    validateUploadSource: jest.fn(),
    GOOGLE_UPLOAD_MAX_BYTES: 25 * 1024 * 1024,
}));
jest.mock("../redis.mjs", () => ({ getRedisConnection: jest.fn() }));

let connection;
let client;
let entries;
const user = { _id: "user-1", userId: "u1", contextId: "context-1" };
const entity = { id: "assistant-1" };
const file = {
    id: "file-123",
    name: "Brief",
    mimeType: "application/vnd.google-apps.document",
    capabilities: { canEdit: true, canShare: true },
};
const call = (args, extras = {}) =>
    executeGoogleDriveTool({
        user,
        entity,
        binding: { chatId: "chat-1" },
        args,
        ...extras,
    });

it("validates sharing recipients with bounded work on malformed input", () => {
    const share = (email) =>
        validateGoogleOperation({
            operation: "share",
            fileId: "file-123",
            email,
            role: "reader",
            requestKey: "share-email",
        });
    expect(() => share("editor+brief@news.example.com")).not.toThrow();
    for (const value of [
        null,
        {},
        "a@@example.com",
        "a@.com",
        "a@example.",
        "a b@example.com",
        "!@!." + "!.".repeat(50000),
    ])
        expect(() => share(value)).toThrow("google_invalid_email");
});
beforeEach(() => {
    jest.clearAllMocks();
    connection = {
        settings: {
            mode: "selected",
            defaultAccess: "edit",
            selectedFiles: [{ id: file.id }],
        },
        credentials: { accessToken: "token" },
    };
    client = {
        file: jest.fn(async () => file),
        request: jest.fn(async () => ({})),
    };
    withConnectorConnection.mockImplementation(
        async (_user, _provider, action) => action(connection),
    );
    createGoogleDriveClient.mockReturnValue(client);
    entries = new Map();
    Activity.findById.mockImplementation(async (id) => entries.get(id));
    Activity.create.mockImplementation(async (value) => {
        const entry = {
            ...value,
            markModified: jest.fn(),
            save: jest.fn(async () => {}),
        };
        entries.set(value._id, entry);
        return entry;
    });
});

it("enforces assistant read/edit/share policy before any Google request", async () => {
    connection.settings.assistants = { "assistant-1": "read" };
    await expect(
        call({ operation: "create_document", name: "Brief", requestKey: "v1" }),
    ).rejects.toThrow("connector_access_denied");
    await expect(
        call({
            operation: "share",
            fileId: file.id,
            email: "editor@example.com",
            role: "writer",
            requestKey: "share-1",
        }),
    ).rejects.toThrow("connector_access_denied");
    expect(googleAccessToken).not.toHaveBeenCalled();
    expect(Activity.create).not.toHaveBeenCalled();
});

it("rejects writes to unselected files even with broad Drive search", async () => {
    connection.settings = {
        mode: "search",
        defaultAccess: "edit",
        selectedFiles: [],
    };
    await expect(
        call({
            operation: "edit_document",
            fileId: file.id,
            revisionId: "r1",
            requests: [
                { insertText: { text: "Hello", location: { index: 1 } } },
            ],
            requestKey: "v1",
        }),
    ).rejects.toThrow("google_select_file_first");
    expect(client.file).not.toHaveBeenCalled();
});

it("refuses stale revisions and preserves requiredRevisionId and tab-aware requests", async () => {
    const args = {
        operation: "edit_document",
        fileId: file.id,
        revisionId: "r1",
        requests: [
            {
                insertText: {
                    text: "نص",
                    location: { index: 4, tabId: "second-tab" },
                },
            },
        ],
        requestKey: "edit-1",
    };
    client.request.mockResolvedValueOnce({ revisionId: "r2" });
    await expect(call(args)).rejects.toThrow("google_document_changed");
    expect(client.request).toHaveBeenCalledTimes(1);
    client.request
        .mockResolvedValueOnce({ revisionId: "r1" })
        .mockResolvedValueOnce({ writeControl: { requiredRevisionId: "r3" } });
    const result = await call({ ...args, requestKey: "edit-2" });
    expect(result.revisionId).toBe("r3");
    expect(client.request.mock.calls.at(-1)[2].body).toEqual({
        requests: args.requests,
        writeControl: { requiredRevisionId: "r1" },
    });
});

it("never substitutes direct edits for unavailable suggestions or anchored comments", () => {
    const before = process.env.GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED;
    delete process.env.GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED;
    try {
        expect(() =>
            validateGoogleOperation({
                operation: "edit_document",
                fileId: file.id,
                revisionId: "r1",
                requests: [{ insertText: { text: "x" } }],
                writeMode: "suggest",
                requestKey: "x",
            }),
        ).toThrow("google_review_preview_unavailable");
        expect(() =>
            validateGoogleOperation({
                operation: "comment",
                fileId: file.id,
                revisionId: "r1",
                tabId: "t1",
                startIndex: 1,
                endIndex: 5,
                content: "Review",
                requestKey: "x",
            }),
        ).toThrow("google_review_preview_unavailable");
        expect(() =>
            validateGoogleOperation({
                operation: "edit_document",
                fileId: file.id,
                revisionId: "r1",
                requests: [{ insertComment: { content: "bypass" } }],
                requestKey: "x",
            }),
        ).toThrow("google_unsupported_edit");
    } finally {
        if (before === undefined)
            delete process.env.GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED;
        else process.env.GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED = before;
    }
});

it("returns the created file after partial failure and does not create a duplicate on retry", async () => {
    client.request.mockResolvedValueOnce(file).mockRejectedValueOnce(
        Object.assign(new Error("google_request_uncertain"), {
            code: "google_request_uncertain",
        }),
    );
    const args = {
        operation: "create_document",
        name: "Brief",
        content: "Hello",
        requestKey: "brief-v1",
    };
    const first = await call(args);
    expect(first).toMatchObject({
        partial: true,
        operationStatus: "uncertain",
        file: { id: file.id },
    });
    const second = await call(args);
    expect(second).toMatchObject({
        operationStatus: "uncertain",
        error: "google_previous_write_incomplete",
        file: { id: file.id },
    });
    expect(client.request).toHaveBeenCalledTimes(2);
    await expect(call({ ...args, content: "Different" })).rejects.toThrow(
        "google_request_key_reused",
    );
});

it("keeps write receipts scoped to the user and assistant, and rechecks access on replay", async () => {
    client.request.mockResolvedValue(file);
    const args = {
        operation: "create_document",
        name: "Brief",
        requestKey: "brief",
    };
    await call(args);
    const again = await call(args);
    expect(again.replayed).toBe(true);
    expect(client.request).toHaveBeenCalledTimes(1);
    await call(args, { user: { ...user, _id: "user-2" } });
    expect(client.request).toHaveBeenCalledTimes(2);
    client.file.mockRejectedValueOnce(
        Object.assign(new Error("revoked"), { status: 403 }),
    );
    await expect(call(args)).rejects.toThrow("revoked");
});

it("writes standard document-level comments and permits sharing only with named recipients", async () => {
    const result = await executeGoogleOperation({
        client,
        connection,
        args: {
            operation: "comment",
            fileId: file.id,
            content: "Please verify the date.",
        },
    });
    expect(result.commentLocation).toBe("document");
    expect(client.request.mock.calls[0]).toMatchObject([
        "drive",
        `files/${file.id}/comments`,
        { method: "POST", body: { content: "Please verify the date." } },
    ]);
    expect(() =>
        validateGoogleOperation({
            operation: "share",
            fileId: file.id,
            role: "owner",
            email: "a@example.com",
            requestKey: "share",
        }),
    ).toThrow("google_invalid_role");
});

const uploadArgs = {
    operation: "upload_file",
    name: "picture.png",
    mimeType: "image/png",
    source: { url: "https://files.example/picture.png" },
    requestKey: "picture-upload",
};

describe("Drive uploads", () => {
    beforeEach(() => {
        connection.credentials.scopes = [
            "https://www.googleapis.com/auth/drive.file",
        ];
        client.request.mockResolvedValue({ ids: ["upload-123"] });
        client.upload = jest.fn(async () => ({ id: "upload-123" }));
        client.file.mockResolvedValue({
            ...file,
            id: "upload-123",
            name: "picture.png",
            mimeType: "image/png",
            size: "3",
            md5Checksum: "900150983cd24fb0d6963f7d28e17f72",
        });
        require("../google-drive-upload.mjs").resolveGoogleUploadSource.mockResolvedValue(
            Buffer.from("abc"),
        );
    });
    it("uploads actual bytes, verifies metadata, remembers the file and replays an identical request once", async () => {
        const result = await call(uploadArgs);
        expect(result).toMatchObject({
            created: true,
            verified: true,
            size: 3,
            file: {
                id: "upload-123",
                url: "https://drive.google.com/file/d/upload-123/view",
            },
        });
        expect(client.upload).toHaveBeenCalledWith(
            { id: "upload-123", name: "picture.png", mimeType: "image/png" },
            Buffer.from("abc"),
        );
        expect(connection.settings.selectedFiles).toContainEqual(
            expect.objectContaining({ id: "upload-123" }),
        );
        expect(await call(uploadArgs)).toMatchObject({
            replayed: true,
            verified: true,
        });
        expect(client.upload).toHaveBeenCalledTimes(1);
        await expect(
            call({ ...uploadArgs, name: "different.png" }),
        ).rejects.toThrow("google_request_key_reused");
        expect(client.upload).toHaveBeenCalledTimes(1);
    });
    it("records a recoverable ID before a timeout and never blindly repeats the upload", async () => {
        client.upload.mockImplementation(async () => {
            expect([...entries.values()][0].details.file.id).toBe("upload-123");
            throw Object.assign(new Error("timeout"), {
                code: "google_request_uncertain",
            });
        });
        expect(await call(uploadArgs)).toMatchObject({
            verified: false,
            operationStatus: "uncertain",
            file: { id: "upload-123" },
        });
        expect(await call(uploadArgs)).toMatchObject({
            verified: false,
            operationStatus: "uncertain",
            error: "google_previous_write_incomplete",
        });
        expect(client.upload).toHaveBeenCalledTimes(1);
    });
    it("does not claim success if the uploaded bytes differ", async () => {
        client.file.mockResolvedValue({
            id: "upload-123",
            size: "3",
            md5Checksum: "wrong",
        });
        expect(await call(uploadArgs)).toMatchObject({
            verified: false,
            error: "google_upload_verification_failed",
            operationStatus: "uncertain",
        });
    });
    it("requires edit permission and the limited file scope before fetching a source", async () => {
        const resolve =
            require("../google-drive-upload.mjs").resolveGoogleUploadSource;
        connection.settings.defaultAccess = "read";
        await expect(call(uploadArgs)).rejects.toThrow(
            "connector_access_denied",
        );
        connection.settings.defaultAccess = "edit";
        connection.credentials.scopes = [];
        await expect(call(uploadArgs)).rejects.toThrow(
            "google_reconnect_required",
        );
        expect(resolve).not.toHaveBeenCalled();
        expect(client.upload).not.toHaveBeenCalled();
    });
    it("requires a selected writable destination folder and stops at the selection cap before writing", async () => {
        await expect(
            call({ ...uploadArgs, folderId: "folder-123" }),
        ).rejects.toThrow("google_select_file_first");
        connection.settings.selectedFiles = Array.from(
            { length: 100 },
            (_, i) => ({ id: `file-${i}` }),
        );
        await expect(
            call({ ...uploadArgs, requestKey: "cap-test" }),
        ).rejects.toThrow("google_selection_limit");
        expect(client.upload).not.toHaveBeenCalled();
    });
    it("validates filenames and MIME types without accepting native Google types or header injection", () => {
        for (const invalid of [
            { name: "../escape.png" },
            { mimeType: "image/png\r\nX: bad" },
            { mimeType: ["image/png"] },
            { mimeType: "application/vnd.google-apps.document" },
        ])
            expect(() =>
                validateGoogleOperation({ ...uploadArgs, ...invalid }),
            ).toThrow("google_invalid_request");
    });
});
