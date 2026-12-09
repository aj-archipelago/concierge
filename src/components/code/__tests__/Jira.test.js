import React from "react";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server.node";
import Jira from "../Jira";

jest.mock("@apollo/client", () => ({ useQuery: () => ({}) }));
jest.mock("../../../graphql", () => ({ QUERIES: {} }));
jest.mock("../../../App", () => ({
    AuthContext: require("react").createContext({}),
}));
jest.mock("next/navigation", () => ({
    useRouter: () => ({}),
    useSearchParams: () => new URLSearchParams(),
}));
jest.mock(
    "../ConnectJiraButton",
    () =>
        function Connected({ onTokenChange }) {
            require("react").useEffect(
                () => onTokenChange("test"),
                [onTokenChange],
            );
            return null;
        },
);
jest.mock(
    "../JiraProjectSelect",
    () =>
        function Selection({ value }) {
            return <span>{value?.site?.name}</span>;
        },
);

it("renders without browser storage and restores the saved site on each mount", async () => {
    const get = jest
        .spyOn(Storage.prototype, "getItem")
        .mockImplementation(() => {
            throw new Error("storage unavailable");
        });
    try {
        expect(renderToString(<Jira />)).toContain("Enter story details");
        expect(get).not.toHaveBeenCalled();
        get.mockReturnValue(JSON.stringify({ site: { name: "Newsroom" } }));
        for (let visit = 0; visit < 2; visit++) {
            const { unmount } = render(<Jira />);
            expect(await screen.findByText("Newsroom")).toBeTruthy();
            unmount();
        }
    } finally {
        get.mockRestore();
    }
});
