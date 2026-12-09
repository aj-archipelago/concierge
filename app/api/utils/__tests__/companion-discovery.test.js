/** @jest-environment node */
import { publicCompanionConfiguration } from "../companion.js";
import { getConnectorConfiguration } from "../connector-configuration.mjs";
jest.mock("../connector-configuration.mjs", () => ({
    getConnectorConfiguration: jest.fn(),
}));
it("discloses only relative authenticated download links and safe service metadata", async () => {
    getConnectorConfiguration.mockResolvedValue({
        status: "ready",
        ready: true,
        available: true,
        values: {
            relayUrl: "https://relay.example",
            adminKey: "admin-secret",
            namespace: "private",
            internalPreview: true,
            downloadMac: "https://files.example/mac.dmg?signature=private",
            downloadWindows: "https://files.example/setup.exe",
        },
    });
    const config = await publicCompanionConfiguration();
    expect(config).toMatchObject({
        internalPreview: true,
        setupUrl: "/companion",
        downloads: {
            mac: "/api/companion/download/mac",
            windows: "/api/companion/download/windows",
        },
    });
    expect(JSON.stringify(config)).not.toMatch(
        /admin-secret|signature|private/,
    );
});
it("keeps downloads discoverable even before relay setup and ignores malformed links", async () => {
    getConnectorConfiguration.mockResolvedValue({
        status: "setup",
        ready: false,
        available: false,
        values: {
            downloadMac: "https://files.example/mac.dmg",
            downloadWindows: "broken",
        },
    });
    expect(await publicCompanionConfiguration()).toMatchObject({
        enabled: false,
        downloads: { mac: "/api/companion/download/mac" },
    });
});
