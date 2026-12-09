import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import GoogleDriveConnection from "../GoogleDriveConnection";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({
        t: (key, options) => (options?.name ? `${key} ${options.name}` : key),
    }),
}));
const originalFetch = global.fetch;
const originalBasePath = process.env.NEXT_PUBLIC_BASE_PATH;
let connection;
beforeEach(() => {
    delete process.env.NEXT_PUBLIC_BASE_PATH;
    connection = {
        enabled: true,
        connected: false,
        searchEnabled: true,
        pickerEnabled: true,
        mode: "selected",
        defaultAccess: "edit",
        assistants: {},
        selectedFiles: [],
        activity: [],
    };
    global.fetch = jest.fn(async (url, options) => {
        if (url.startsWith("/api/colleagues"))
            return {
                ok: true,
                json: async () => ({
                    colleagues: [{ id: "assistant-1", name: "Researcher" }],
                }),
            };
        if (options?.method === "PATCH") {
            const body = JSON.parse(options.body);
            if (body.action === "remove")
                connection.selectedFiles = connection.selectedFiles.filter(
                    (file) => file.id !== body.fileId,
                );
            if (body.action === "access" && body.entityId)
                connection.assistants[body.entityId] = body.access;
        }
        return { ok: true, json: async () => ({ ...connection }) };
    });
});
afterEach(() => {
    global.fetch = originalFetch;
    if (originalBasePath === undefined)
        delete process.env.NEXT_PUBLIC_BASE_PATH;
    else process.env.NEXT_PUBLIC_BASE_PATH = originalBasePath;
    jest.restoreAllMocks();
});

it("opens Google sign-in from the user's click and displays administrator setup state", async () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<GoogleDriveConnection />);
    const connect = await screen.findByRole("button", { name: /Connect/ });
    await waitFor(() => expect(connect).toBeEnabled());
    fireEvent.click(connect);
    expect(open).toHaveBeenCalledWith(
        "/code/google-drive?start=selected",
        "_blank",
        expect.stringContaining("noopener"),
    );
});

it("uses the deployment prefix for connection requests and Google sign-in", async () => {
    process.env.NEXT_PUBLIC_BASE_PATH = "/concierge";
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<GoogleDriveConnection />);
    const connect = await screen.findByRole("button", { name: /Connect/ });
    await waitFor(() => expect(connect).toBeEnabled());
    expect(global.fetch).toHaveBeenCalledWith(
        "/concierge/api/connectors/google",
    );
    fireEvent.click(connect);
    expect(open).toHaveBeenCalledWith(
        "/concierge/code/google-drive?start=selected",
        "_blank",
        expect.stringContaining("noopener"),
    );
});

it("keeps canonical links, removes only a selection, and changes one assistant's access", async () => {
    connection.connected = true;
    connection.account = { email: "editor@example.com" };
    connection.selectedFiles = [
        {
            id: "document-123",
            name: "Arabic research",
            mimeType: "application/vnd.google-apps.document",
        },
    ];
    render(<GoogleDriveConnection />);
    const source = await screen.findByRole("link", { name: "Arabic research" });
    expect(source).toHaveAttribute(
        "href",
        "https://docs.google.com/document/d/document-123/edit",
    );
    fireEvent.click(
        screen.getByRole("button", { name: /google_access_and_activity/ }),
    );
    const access = await screen.findByRole("combobox", {
        name: "google_access_for Researcher",
    });
    fireEvent.change(access, { target: { value: "read" } });
    await waitFor(() =>
        expect(global.fetch).toHaveBeenCalledWith(
            "/api/connectors/google",
            expect.objectContaining({
                method: "PATCH",
                body: JSON.stringify({
                    action: "access",
                    entityId: "assistant-1",
                    access: "read",
                }),
            }),
        ),
    );
    await waitFor(() =>
        expect(
            screen.getByRole("button", {
                name: "Remove {{name}} Arabic research",
            }),
        ).toBeEnabled(),
    );
    fireEvent.click(
        screen.getByRole("button", { name: "Remove {{name}} Arabic research" }),
    );
    await waitFor(() =>
        expect(
            screen.queryByRole("link", { name: "Arabic research" }),
        ).not.toBeInTheDocument(),
    );
    expect(
        global.fetch.mock.calls.some(
            ([, options]) => options?.method === "DELETE",
        ),
    ).toBe(false);
});

it("shows connection errors without claiming a successful connection", async () => {
    global.fetch.mockResolvedValue({
        ok: false,
        json: async () => ({ error: "google_reconnect_required" }),
    });
    render(<GoogleDriveConnection />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "google_reconnect_required",
    );
    expect(
        screen.queryByRole("button", { name: "google_choose_documents" }),
    ).not.toBeInTheDocument();
});

it("lets a user return to selected files after an admin disables broad search", async () => {
    connection.connected = true;
    connection.mode = "search";
    connection.searchEnabled = false;
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<GoogleDriveConnection />);
    fireEvent.click(
        await screen.findByRole("button", {
            name: /google_access_and_activity/,
        }),
    );
    fireEvent.click(
        await screen.findByRole("button", { name: "google_use_selected_mode" }),
    );
    expect(open).toHaveBeenCalledWith(
        "/code/google-drive?start=selected",
        "_blank",
        expect.any(String),
    );
});
