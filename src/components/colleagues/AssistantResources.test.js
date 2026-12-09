import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import axios from "axios";
import AssistantResources from "./AssistantResources";
jest.mock("axios");
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("@tanstack/react-query", () => ({
    useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("@/components/share/UserPicker", () => () => <div />);
const assistant = { id: "reviewer", editable: true, isOwner: true };
const sharing = { visibility: "private", recipients: [] };
beforeEach(() => {
    jest.clearAllMocks();
    axios.get.mockReset();
    axios.post.mockReset();
    axios.get.mockImplementation(async (url) => ({
        data: url.endsWith("/materials") ? { files: [] } : sharing,
    }));
});
it("keeps sharing available when materials fail and only shows an empty list after retry succeeds", async () => {
    axios.get.mockImplementation(async (url) => {
        if (url.endsWith("/materials")) throw new Error("Denied");
        return { data: sharing };
    });
    render(<AssistantResources assistant={assistant} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "assistantDirectory.materialsLoadError",
    );
    expect(
        screen.queryByText("assistantDirectory.noMaterials"),
    ).not.toBeInTheDocument();
    expect(
        screen.getByRole("button", { name: "assistantDirectory.saveSharing" }),
    ).toBeEnabled();
    expect(screen.getByLabelText("assistantDirectory.upload")).toBeDisabled();
    fireEvent.change(
        screen.getByRole("combobox", { name: "assistantDirectory.visibility" }),
        { target: { value: "public" } },
    );
    axios.get.mockResolvedValue({ data: { files: [] } });
    fireEvent.click(
        screen.getByRole("button", {
            name: "assistantDirectory.retryMaterials",
        }),
    );
    expect(
        await screen.findByText("assistantDirectory.noMaterials"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("assistantDirectory.upload")).toBeEnabled();
    expect(
        screen.getByRole("combobox", { name: "assistantDirectory.visibility" }),
    ).toHaveValue("public");
});
it("keeps files visible when sharing fails and retries sharing separately", async () => {
    axios.get.mockImplementation(async (url) => {
        if (url.endsWith("/sharing")) throw new Error("Unavailable");
        return { data: { files: [{ path: "skills/review/SKILL.md" }] } };
    });
    render(<AssistantResources assistant={assistant} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "assistantDirectory.sharingLoadError",
    );
    expect(screen.getByText("skills/review/SKILL.md")).toBeInTheDocument();
    expect(screen.getByLabelText("assistantDirectory.upload")).toBeEnabled();
    axios.get.mockResolvedValue({ data: sharing });
    fireEvent.click(
        screen.getByRole("button", { name: "assistantDirectory.retrySharing" }),
    );
    expect(
        await screen.findByRole("button", {
            name: "assistantDirectory.saveSharing",
        }),
    ).toBeEnabled();
    expect(screen.getByText("skills/review/SKILL.md")).toBeInTheDocument();
});
it("does not request owner sharing settings for a viewer", async () => {
    render(
        <AssistantResources
            assistant={{ ...assistant, isOwner: false, editable: false }}
        />,
    );
    await screen.findByText("assistantDirectory.noMaterials");
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(
        screen.queryByLabelText("assistantDirectory.upload"),
    ).not.toBeInTheDocument();
});
it("clears a stale empty list if refreshing after upload fails", async () => {
    render(<AssistantResources assistant={assistant} />);
    await screen.findByText("assistantDirectory.noMaterials");
    axios.post.mockResolvedValue({ data: { success: true } });
    axios.get.mockRejectedValue(new Error("Unavailable"));
    fireEvent.change(screen.getByLabelText("assistantDirectory.upload"), {
        target: { files: [new File(["reference"], "reference.txt")] },
    });
    expect(
        await screen.findByText("assistantDirectory.materialsLoadError"),
    ).toBeInTheDocument();
    expect(
        screen.queryByText("assistantDirectory.noMaterials"),
    ).not.toBeInTheDocument();
    expect(
        screen.queryByText("assistantDirectory.saved"),
    ).not.toBeInTheDocument();
});

it("keeps an edited skill visible after a conflict and only reports a verified save", async () => {
    const path = "skills/privacy/SKILL.md";
    axios.get.mockImplementation(async (url) => ({
        data: url.endsWith("/materials")
            ? { files: [{ path }] }
            : url.endsWith("/sharing")
              ? sharing
              : {
                    path,
                    exists: true,
                    editableText: true,
                    content: "Check consent",
                    revision: "old",
                },
    }));
    render(<AssistantResources assistant={assistant} />);
    fireEvent.click(await screen.findByRole("button", { name: path }));
    const editor = await screen.findByRole("textbox", {
        name: "assistantDirectory.materialContent",
    });
    fireEvent.change(editor, {
        target: { value: "Check consent and retention" },
    });
    axios.put.mockRejectedValueOnce({
        response: { data: { error: "Reload and merge" } },
    });
    fireEvent.click(
        screen.getByRole("button", { name: "assistantDirectory.saveMaterial" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Reload and merge",
    );
    expect(editor).toHaveValue("Check consent and retention");
    expect(
        screen.queryByText("assistantDirectory.saved"),
    ).not.toBeInTheDocument();
    expect(axios.put).toHaveBeenCalledWith(
        expect.stringContaining("/materials"),
        {
            path,
            content: "Check consent and retention",
            expectedRevision: "old",
        },
    );
});
it("viewers can read a skill but have no save or history actions", async () => {
    const path = "skills/privacy/SKILL.md";
    axios.get.mockImplementation(async (url) => ({
        data: url.endsWith("/materials")
            ? { files: [{ path }] }
            : {
                  path,
                  exists: true,
                  editableText: true,
                  content: "Check consent",
                  revision: "current",
              },
    }));
    render(
        <AssistantResources
            assistant={{ ...assistant, editable: false, isOwner: false }}
        />,
    );
    fireEvent.click(await screen.findByRole("button", { name: path }));
    expect(
        await screen.findByRole("textbox", {
            name: "assistantDirectory.materialContent",
        }),
    ).toHaveAttribute("readonly");
    expect(
        screen.queryByRole("button", {
            name: "assistantDirectory.saveMaterial",
        }),
    ).not.toBeInTheDocument();
    expect(
        screen.queryByRole("button", {
            name: "assistantDirectory.materialHistory",
        }),
    ).not.toBeInTheDocument();
});
