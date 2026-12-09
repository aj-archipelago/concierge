/** @jest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { useArticleEditor } from "../useArticleEditor";

jest.mock("../../App", () => {
    const { createContext } = require("react");
    return {
        AuthContext: createContext({ user: { contextId: "fixture" } }),
        ServerContext: createContext({ serverUrl: "" }),
    };
});
jest.mock("../../utils/fileUploadUtils", () => ({}));
jest.mock("../../../app/workspaces/[id]/components/chatFileUtils", () => ({}));
jest.mock("react-i18next", () => {
    const t = (key) => key;
    return { useTranslation: () => ({ t }) };
});

it("loads a versioned article fragment and reordered metadata after the workspace write", async () => {
    let html = "";
    const oldFetch = global.fetch;
    const fetch = jest.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => html,
    }));
    global.fetch = fetch;
    try {
        const { result, rerender, unmount } = renderHook(
            ({ version }) =>
                useArticleEditor("/workspace/a.html", version, {
                    sharedArticleId: "shared",
                    readOnly: true,
                }),
            { initialProps: { version: 1 } },
        );
        await waitFor(() =>
            expect(result.current.loading.isLoading).toBe(false),
        );
        html =
            '<meta content="Updated &amp; checked" id="title"><article><p>Saved draft</p></article>';
        rerender({ version: 2 });
        await waitFor(() =>
            expect(result.current.state.content).toContain(
                "<p>Saved draft</p>",
            ),
        );
        expect(result.current.state.headline).toBe("Updated & checked");
        expect(
            fetch.mock.calls.every(
                ([url]) => url === "/api/articles/shared/content",
            ),
        ).toBe(true);
        expect(result.current.hasChanges).toBe(false);
        unmount();
    } finally {
        global.fetch = oldFetch;
    }
});
