import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import HomeOutputSandbox from "./HomeOutputSandbox";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("next/navigation", () => ({
    useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock("@/src/contexts/ThemeProvider", () => ({
    ThemeContext: require("react").createContext({ theme: "light" }),
}));
jest.mock("@/src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "ltr" }),
}));
jest.mock("@/src/components/sandbox/OutputSandbox", () => ({
    __esModule: true,
    default: () => <div>Home app</div>,
}));
const mockOpenDiscussion = jest.fn().mockResolvedValue(true);
jest.mock("@/src/hooks/useOpenAppletDiscussion", () => ({
    __esModule: true,
    default: () => ({ openDiscussion: mockOpenDiscussion, isOpening: false }),
}));

test("custom Home passes its app identity into a discussion of the full-page draft", async () => {
    render(
        <HomeOutputSandbox
            html="<p>Home</p>"
            applet={{ appletId: "my-home", canEdit: true }}
        />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Discuss with agent" }));
    expect(mockOpenDiscussion).toHaveBeenCalledWith(
        { appletId: "my-home", canEdit: true },
        "draft",
    );
});

test("a viewer can return to standard Home without receiving edit controls", () => {
    render(
        <HomeOutputSandbox
            html="<p>Home</p>"
            applet={{ appletId: "shared-home", canEdit: false }}
        />,
    );
    expect(
        screen.queryByRole("button", { name: "Discuss with agent" }),
    ).not.toBeInTheDocument();
    expect(
        screen.getByRole("button", { name: "Use standard Home" }),
    ).toBeInTheDocument();
});
