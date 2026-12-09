import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import CompanionPage from "../page";
jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../../src/layout/PageHeader", () => () => null);
jest.mock("../../../src/components/chat/LocalComputers", () => () => (
    <div>Pair this computer</div>
));
jest.mock("../../../src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "rtl" }),
}));
afterEach(() => {
    delete global.fetch;
});
it("keeps installer downloads visible when the relay is not set up", async () => {
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
            enabled: false,
            downloads: { mac: "https://downloads.example/companion.dmg" },
        }),
    }));
    render(<CompanionPage />);
    expect(
        await screen.findByRole("link", { name: "Download for Mac" }),
    ).toHaveAttribute("href", "https://downloads.example/companion.dmg");
    expect(
        screen.queryByRole("link", { name: "Download for Windows" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("companion_download_pending")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("dir", "rtl");
    expect(screen.queryByText("companion_mac_preview_gatekeeper")).toBeNull();
});
it("reports a discovery failure without inventing download links", async () => {
    global.fetch = jest.fn(async () => ({ ok: false }));
    render(<CompanionPage />);
    expect(await screen.findAllByText("companion_download_error")).toHaveLength(
        2,
    );
    expect(
        screen.queryByRole("link", { name: "Download for Mac" }),
    ).not.toBeInTheDocument();
});

it("shows the Mac first-launch and Keychain steps with internal Mac downloads", async () => {
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
            internalPreview: true,
            downloads: { mac: "/api/companion/download/mac" },
        }),
    }));
    render(<CompanionPage />);
    expect(
        await screen.findByText("companion_mac_preview_gatekeeper"),
    ).toBeInTheDocument();
    expect(
        screen.getByText("companion_mac_preview_keychain"),
    ).toBeInTheDocument();
});
