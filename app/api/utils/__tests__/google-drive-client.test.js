/** @jest-environment node */
import {
    assertSelectedFile,
    createGoogleDriveClient,
    driveSearchQuery,
    googleFileId,
    projectGoogleDocument,
    searchGoogleFiles,
} from "../google-drive-client.mjs";

jest.mock("../connector-store.mjs", () => ({
    connectorError: (code, status = 400) =>
        Object.assign(new Error(code), { code, status }),
}));

it("accepts canonical Google links and refuses unrelated hosts and malformed IDs", () => {
    expect(
        googleFileId("https://docs.google.com/document/d/document-123/edit"),
    ).toBe("document-123");
    expect(googleFileId("https://drive.google.com/open?id=file-123")).toBe(
        "file-123",
    );
    for (const value of [
        "https://docs.google.com.attacker.test/document/d/file-123/edit",
        "../users/another",
        "https://localhost/x",
        "x",
    ])
        expect(() => googleFileId(value)).toThrow("google_invalid_file");
});

it("separates broad search permission from permission to edit selected files", () => {
    expect(() =>
        assertSelectedFile({ mode: "search" }, "file-123"),
    ).not.toThrow();
    expect(() =>
        assertSelectedFile({ mode: "search" }, "file-123", { write: true }),
    ).toThrow("google_select_file_first");
    expect(() =>
        assertSelectedFile({ mode: "selected", selectedFiles: [] }, "file-123"),
    ).toThrow();
    expect(() =>
        assertSelectedFile(
            { mode: "selected", selectedFiles: [{ id: "file-123" }] },
            "file-123",
            { write: true },
        ),
    ).not.toThrow();
});

it("preserves Arabic, tables, UTF-16 positions, and nested tab identities without duplicating text", () => {
    const paragraph = (content, startIndex, endIndex) => ({
        startIndex,
        endIndex,
        paragraph: { elements: [{ textRun: { content } }] },
    });
    const document = {
        documentId: "doc-123",
        revisionId: "rev-1",
        title: "مراجعة",
        tabs: [
            {
                tabProperties: { tabId: "tab-a", title: "Main" },
                documentTab: {
                    body: {
                        content: [
                            paragraph("مرحبًا 🌍\n", 1, 11),
                            {
                                startIndex: 11,
                                endIndex: 21,
                                table: {
                                    tableRows: [
                                        {
                                            tableCells: [
                                                {
                                                    content: [
                                                        paragraph(
                                                            "Table\n",
                                                            12,
                                                            18,
                                                        ),
                                                    ],
                                                },
                                            ],
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                },
                childTabs: [
                    {
                        tabProperties: { tabId: "tab-b", title: "Child" },
                        documentTab: {
                            body: { content: [paragraph("Child\n", 1, 7)] },
                        },
                    },
                ],
            },
        ],
    };
    const result = projectGoogleDocument(document);
    expect(result.tabs.map((t) => t.tabId)).toEqual(["tab-a", "tab-b"]);
    expect(result.text).toBe("مرحبًا 🌍\nTable\nChild\n");
    expect(result.document.tabs[0].documentTab.body.content[0].endIndex).toBe(
        11,
    );
    const range = projectGoogleDocument(document, {
        tabId: "tab-a",
        startIndex: 11,
        endIndex: 21,
    });
    expect(range.text).toBe("Table\n");
    expect(() => projectGoogleDocument(document, { startIndex: 1 })).toThrow(
        "google_tab_required",
    );
});

it("revalidates selected files and excludes revoked access without enumerating Drive", async () => {
    const client = {
        file: jest.fn(async (id) => {
            if (id === "revoked")
                throw Object.assign(new Error("denied"), { status: 403 });
            return { id, name: "Research brief", mimeType: "text/plain" };
        }),
        request: jest.fn(),
    };
    const result = await searchGoogleFiles(
        client,
        { query: "brief" },
        {
            mode: "selected",
            selectedFiles: [{ id: "allowed" }, { id: "revoked" }],
        },
    );
    expect(result.files.map((f) => f.id)).toEqual(["allowed"]);
    expect(client.request).not.toHaveBeenCalled();
});

it("escapes search text and preserves pagination and incomplete-search signals", async () => {
    const query = driveSearchQuery({
        query: "editor's \\ notes",
        folderId: "folder-123",
    });
    expect(query).toContain("editor\\'s \\\\ notes");
    expect(query).toContain("'folder-123' in parents");
    const client = {
        request: jest.fn(async () => ({
            files: [],
            nextPageToken: "next",
            incompleteSearch: true,
        })),
    };
    const result = await searchGoogleFiles(
        client,
        { query: "news", pageToken: "page-2" },
        { mode: "search" },
    );
    expect(client.request.mock.calls[0][2].query).toMatchObject({
        pageToken: "page-2",
        includeItemsFromAllDrives: true,
        supportsAllDrives: true,
    });
    expect(result).toMatchObject({
        nextPageToken: "next",
        incompleteSearch: true,
    });
});

it("sends credentials only to fixed Google APIs, refuses redirects, and redacts provider errors", async () => {
    const original = global.fetch;
    global.fetch = jest.fn(
        async () =>
            new Response(
                JSON.stringify({
                    error: { message: "private source contents" },
                }),
                { status: 403 },
            ),
    );
    try {
        const client = createGoogleDriveClient("secret-token");
        await expect(client.file("file-123")).rejects.toThrow(
            "google_file_access_denied",
        );
        const requested = new URL(global.fetch.mock.calls[0][0]);
        expect(requested.origin).toBe("https://www.googleapis.com");
        expect(requested.pathname).toBe("/drive/v3/files/file-123");
        expect(global.fetch.mock.calls[0][1]).toMatchObject({
            redirect: "error",
            cache: "no-store",
            headers: { Authorization: "Bearer secret-token" },
        });
        await expect(
            client.request("drive", "https://other.test"),
        ).rejects.toThrow("google_invalid_request");
    } finally {
        global.fetch = original;
    }
});

it("sends resumable upload bytes only to the fixed Google upload API", async () => {
    const original = global.fetch;
    const bytes = Buffer.from([0, 255, 1, 0, 128]);
    global.fetch = jest
        .fn()
        .mockResolvedValueOnce(
            new Response(null, {
                status: 200,
                headers: {
                    location:
                        "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=reserved",
                },
            }),
        )
        .mockResolvedValueOnce(
            new Response(JSON.stringify({ id: "upload-123" })),
        );
    try {
        const client = createGoogleDriveClient("secret-token");
        await client.upload(
            { id: "upload-123", name: "picture.png", mimeType: "image/png" },
            bytes,
        );
        const [url, init] = global.fetch.mock.calls[0];
        expect(url).toContain(
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
        );
        expect(init.headers).toMatchObject({
            "X-Upload-Content-Type": "image/png",
            "X-Upload-Content-Length": "5",
        });
        expect(JSON.parse(init.body).id).toBe("upload-123");
        const [target, put] = global.fetch.mock.calls[1];
        expect(target).toContain("upload_id=reserved");
        expect(put).toMatchObject({
            method: "PUT",
            redirect: "error",
            body: bytes,
            headers: {
                "Content-Type": "image/png",
                Authorization: "Bearer secret-token",
            },
        });
    } finally {
        global.fetch = original;
    }
});

it.each([
    "https://evil.example/upload?upload_id=x",
    "https://www.googleapis.com/drive/v3/files?upload_id=x",
    "https://user:pass@www.googleapis.com/upload/drive/v3/files?upload_id=x",
])(
    "refuses credential redirection in an upload session: %s",
    async (location) => {
        const original = global.fetch;
        global.fetch = jest.fn(
            async () =>
                new Response(null, { status: 200, headers: { location } }),
        );
        try {
            await expect(
                createGoogleDriveClient("secret-token").upload(
                    { mimeType: "image/png" },
                    Buffer.from("x"),
                ),
            ).rejects.toThrow("google_request_uncertain");
            expect(global.fetch).toHaveBeenCalledTimes(1);
        } finally {
            global.fetch = original;
        }
    },
);
