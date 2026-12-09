import React from "react";
import {
    render,
    screen,
    fireEvent,
    waitFor,
    within,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import Page from "./page";
import useConnectorCatalog from "../../../src/hooks/useConnectorCatalog";
import { CONNECTOR_PROVIDERS } from "../../../src/utils/connectorProviders";

jest.mock("react-i18next", () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
jest.mock("../../../src/contexts/LanguageProvider", () => ({
    LanguageContext: require("react").createContext({ direction: "rtl" }),
}));
jest.mock("../../../src/layout/PageHeader", () => ({
    __esModule: true,
    default: ({ children }) => <header>{children}</header>,
}));
jest.mock("../../../src/hooks/useConnectorCatalog");
const googleForm = () =>
    within(screen.getByRole("region", { name: "google_drive_title" }));
let catalog;
let setCatalog;
beforeEach(() => {
    catalog = {
        revision: 3,
        canSave: true,
        providers: CONNECTOR_PROVIDERS.map((p) => ({
            id: p.id,
            enabled: true,
            status: "ready",
            missing: [],
            values: { clientId: "saved-client" },
            secrets: { clientSecret: true },
            sources: { clientSecret: "admin" },
            registrations: [],
        })),
    };
    setCatalog = jest.fn();
    useConnectorCatalog.mockReturnValue({
        catalog,
        setCatalog,
        refresh: jest.fn(),
    });
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({ ...catalog, revision: 4 }),
    }));
});

it("renders every provider, masks saved secrets, and only submits fields the admin changed", async () => {
    render(<Page />);
    for (const p of CONNECTOR_PROVIDERS)
        expect(
            screen.getByRole("button", {
                name: new RegExp(p.name),
            }),
        ).toBeInTheDocument();
    const secret = googleForm().getByLabelText("connector_client_secret *");
    expect(secret).toHaveValue("");
    expect(secret).toHaveAttribute("type", "password");
    fireEvent.change(googleForm().getByLabelText("connector_client_id *"), {
        target: { value: "new-client" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(setCatalog).toHaveBeenCalled());
    const payload = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(payload).toMatchObject({
        provider: "google",
        revision: 3,
        enabled: true,
        values: { clientId: "new-client" },
    });
    expect(payload.values.clientSecret).toBeUndefined();
});

it("keeps an unsaved form's original revision across a background refresh", async () => {
    const { rerender } = render(<Page />);
    fireEvent.change(googleForm().getByLabelText("connector_client_id *"), {
        target: { value: "draft" },
    });
    useConnectorCatalog.mockReturnValue({
        catalog: { ...catalog, revision: 5 },
        setCatalog,
        refresh: jest.fn(),
    });
    rerender(<Page />);
    global.fetch.mockResolvedValue({
        ok: false,
        json: async () => ({ error: "connector_settings_conflict" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "connector_settings_conflict",
    );
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).revision).toBe(3);
    expect(googleForm().getByLabelText("connector_client_id *")).toHaveValue(
        "draft",
    );
});

it("allows explicit secret clearing and blocks saving when encryption is unavailable", () => {
    useConnectorCatalog.mockReturnValue({
        catalog: { ...catalog, canSave: false },
        setCatalog,
        refresh: jest.fn(),
    });
    render(<Page />);
    const google = screen.getByRole("region", { name: "google_drive_title" });
    fireEvent.click(within(google).getByLabelText("connector_clear_secret"));
    expect(
        within(google).getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(
        "connector_encryption_required",
    );
});
