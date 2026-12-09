import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryEditorContent } from "./MemoryEditor";

jest.mock("../contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../graphql", () => ({
    QUERIES: { SYS_READ_MEMORY: "read", SYS_SAVE_MEMORY: "save" },
}));
const mockMutate = jest.fn();
const mockQuery = jest.fn();
jest.mock("@apollo/client", () => ({
    useApolloClient: () => ({ mutate: mockMutate }),
    useQuery: (...args) => mockQuery(...args),
}));
const source = {
    memoryUser: "old nonstandard row\r\n",
    memoryLegacy: "before sections\n",
    memoryVersion: "old",
};
const view = {
    data: {
        sys_read_memory: {
            result: JSON.stringify({ ...source, memoryRevision: "first" }),
        },
    },
    refetch: jest.fn(async () => ({})),
};
beforeEach(() => {
    jest.clearAllMocks();
    mockQuery.mockReturnValue(view);
});
const user = { contextId: "private-desk", contextKey: "synthetic-key" };
it("keeps edits open after a stale revision and acknowledges an exact successful save", async () => {
    const onClose = jest.fn(),
        onSaved = jest.fn();
    mockMutate.mockResolvedValueOnce({
        data: {
            sys_save_memory: {
                errors: ["Memory changed. Reload before saving."],
            },
        },
    });
    mockMutate.mockImplementation(async ({ variables }) => ({
        data: { sys_save_memory: { result: variables.aiMemory } },
    }));
    render(
        <MemoryEditorContent
            user={user}
            entityId="desk"
            onSaved={onSaved}
            onClose={onClose}
        />,
    );
    const save = screen.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(
        await screen.findByText(
            "Memory changed. Reopen the editor before saving.",
        ),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSaved).toHaveBeenCalledTimes(1);
    const { variables, fetchPolicy } = mockMutate.mock.calls[1][0];
    expect(variables).toMatchObject({
        ...user,
        entityId: "desk",
        expectedRevision: "first",
    });
    expect(JSON.parse(variables.aiMemory)).toEqual(source);
    expect(fetchPolicy).toBe("no-cache");
});
it("an unreadable archive cannot become a blank save", async () => {
    mockQuery.mockReturnValue({
        data: { sys_read_memory: { errors: ["Cannot decrypt archive"] } },
    });
    render(<MemoryEditorContent user={user} />);
    expect(
        await screen.findByText("Cannot decrypt archive"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(mockMutate).not.toHaveBeenCalled();
});
