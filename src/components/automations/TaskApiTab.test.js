import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios from "axios";
import TaskApiTab from "@/components/share/TaskApiTab";

jest.mock("axios");
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));

test("an owner can publish and remove the existing pathway and see its API call", async () => {
    const binding = {
        publisher: "reporter",
        url: "https://example.org/graphql",
        query: 'query RunTask($text: String) { executeWorkspace(userId: "reporter", pathwayName: "weekly_updates", text: $text) { result errors resultData } }',
        pathwayName: "weekly_updates",
        connectorKeys: [],
        assistantConnectorKeys: ["jira"],
    };
    const result = {
        endpoints: [],
        workspaces: ["weekly_updates"],
        assistantConnectorKeys: ["jira"],
        connectors: ["jira"],
    };
    axios.get.mockImplementation(async () => ({ data: { ...result } }));
    axios.mockImplementation(async ({ method }) => {
        result.endpoints = method === "put" ? [binding] : [];
        return { data: {} };
    });
    const cache = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    render(
        <QueryClientProvider client={cache}>
            <TaskApiTab taskId="task" />
        </QueryClientProvider>,
    );
    const name = await screen.findByLabelText("Pathway name");
    fireEvent.change(name, { target: { value: "weekly_updates" } });
    fireEvent.click(
        screen.getByRole("button", { name: "Publish Task as API" }),
    );
    expect(
        await screen.findByText(/executeWorkspace\(userId:/),
    ).toHaveTextContent('pathwayName: "weekly_updates"');
    expect(axios).toHaveBeenCalledWith({
        method: "put",
        url: "/api/automations/task/endpoints",
        data: {
            pathwayName: "weekly_updates",
            connectorKeys: [],
            assistantConnectorKeys: ["jira"],
        },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unpublish" }));
    await waitFor(() =>
        expect(screen.queryByText(/executeWorkspace\(userId:/)).toBeNull(),
    );
});
