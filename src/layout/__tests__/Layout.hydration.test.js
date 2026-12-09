/* eslint-disable testing-library/no-node-access -- Hydration must preserve the server DOM nodes, not replace them. */
import React from "react";
import { act } from "@testing-library/react";
import { renderToString } from "react-dom/server.node";
import { hydrateRoot } from "react-dom/client";
import Layout from "../Layout";
import { AuthContext } from "../../App";
import { LanguageContext } from "../../contexts/LanguageProvider";
import { ThemeContext } from "../../contexts/ThemeProvider";

let mockPosition;
let mockPathname = "/tasks";
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
    useSelector: (select) =>
        select({ chat: { chatBox: { position: mockPosition } } }),
    useDispatch: () => mockDispatch,
}));
jest.mock("next/navigation", () => ({
    usePathname: () => mockPathname,
    useSearchParams: () => new URLSearchParams(),
    useRouter: () => ({}),
}));
jest.mock("../../App", () => ({
    AuthContext: require("react").createContext({}),
}));
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../components/chat/ChatBox", () => () => (
    <aside data-testid="dock">Saved chat dock</aside>
));
jest.mock("../../components/help/UpdatesButton", () => () => null);
jest.mock(
    "../../components/notifications/NotificationButton",
    () => () => null,
);
jest.mock("../../components/Tos", () => () => null);
jest.mock("../../components/portal/PersonalizationPortal", () => () => null);
jest.mock("../../components/tour/TourOverlay", () => () => null);
jest.mock("../ProfileDropdown", () => () => null);
jest.mock("../SidebarBrand", () => () => null);
jest.mock("../Sidebar", () =>
    require("react").forwardRef(function Sidebar({ isPinned }, _ref) {
        return <nav data-testid="sidebar" data-pinned={String(isPinned)} />;
    }),
);
jest.mock("../Footer", () => () => null);
jest.mock("../../../app/admin/components/AdminNav", () => () => null);
jest.mock("../../contexts/ProgressContext", () => ({
    ProgressProvider: ({ children }) => children,
}));

beforeEach(() => {
    localStorage.clear();
    mockDispatch.mockClear();
    mockPathname = "/tasks";
});

it.each([
    ["closed", false],
    ["docked", true],
    ["full", true],
    [undefined, false],
])(
    "hydrates with saved dock %s and sidebar pin %s without resetting either",
    async (position, pinned) => {
        const tree = (
            <AuthContext.Provider value={{ user: {} }}>
                <LanguageContext.Provider
                    value={{ language: "en", direction: "ltr" }}
                >
                    <ThemeContext.Provider value={{ theme: "light" }}>
                        <Layout>
                            <p>Saved task content</p>
                        </Layout>
                    </ThemeContext.Provider>
                </LanguageContext.Provider>
            </AuthContext.Provider>
        );
        mockPosition = undefined; // No local storage in the server's Redux store.
        const view = renderToString(tree);
        const container = document.createElement("div");
        container.innerHTML = view;
        document.body.append(container);
        expect(container.querySelector('[data-testid="dock"]')).toBeNull();
        expect(
            container.querySelector('[data-testid="sidebar"]').dataset.pinned,
        ).toBe("false");
        const savedContent = container.querySelector("p");
        localStorage.setItem("concierge-sidebar-pinned", String(pinned));
        localStorage.setItem(
            "chatbox",
            JSON.stringify({ position, width: 420 }),
        );
        const write = jest.spyOn(Storage.prototype, "setItem");
        mockPosition = position;
        const onRecoverableError = jest.fn();
        let root;
        try {
            await act(async () => {
                root = hydrateRoot(container, tree, { onRecoverableError });
            });
            expect(onRecoverableError).not.toHaveBeenCalled();
            expect(container.querySelector("p")).toBe(savedContent);
            expect(!!container.querySelector('[data-testid="dock"]')).toBe(
                ["docked", "full"].includes(position),
            );
            expect(
                container.querySelector('[data-testid="sidebar"]').dataset
                    .pinned,
            ).toBe(String(pinned));
            expect(write).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalled();
        } finally {
            await act(async () => root?.unmount());
            container.remove();
            write.mockRestore();
        }
    },
);

it("does not mount ChatBox on /chat/[id] routes even when saved position is docked", async () => {
    mockPathname = "/chat/507f1f77bcf86cd799439011";
    const tree = (
        <AuthContext.Provider value={{ user: {} }}>
            <LanguageContext.Provider
                value={{ language: "en", direction: "ltr" }}
            >
                <ThemeContext.Provider value={{ theme: "light" }}>
                    <Layout>
                        <p>Chat page content</p>
                    </Layout>
                </ThemeContext.Provider>
            </LanguageContext.Provider>
        </AuthContext.Provider>
    );
    mockPosition = undefined;
    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    document.body.append(container);
    localStorage.setItem(
        "chatbox",
        JSON.stringify({ position: "docked", width: 420 }),
    );
    mockPosition = "docked";
    let root;
    try {
        await act(async () => {
            root = hydrateRoot(container, tree);
        });
        expect(container.querySelector('[data-testid="dock"]')).toBeNull();
    } finally {
        await act(async () => root?.unmount());
        container.remove();
    }
});
