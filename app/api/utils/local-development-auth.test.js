/** @jest-environment node */
import { isRequestAuthorized } from "./requestAuthorization";

jest.mock("../../../config/index", () => ({ auth: { provider: "entra" } }));

const original = { ...process.env };
afterEach(() => {
    process.env = { ...original };
});

test.each([
    { NODE_ENV: "production" },
    { NODE_ENV: "development", WEBSITE_SITE_NAME: "hosted-dev" },
    { NODE_ENV: "development", WEBSITE_INSTANCE_ID: "hosted-instance" },
])("hosted request authorization rejects a local cookie: %j", (environment) => {
    process.env = {
        ...original,
        ...environment,
        ENTRA_AUTHORIZED_TENANT_IDS: "allowed-tenant",
    };
    const request = new Request("https://concierge.example/api/users/me", {
        headers: { cookie: "local_auth_token=local-test" },
    });
    expect(isRequestAuthorized(request)).toBe(false);
});

test("local development keeps its mock sign-in support", () => {
    process.env.NODE_ENV = "development";
    delete process.env.WEBSITE_SITE_NAME;
    delete process.env.WEBSITE_INSTANCE_ID;
    expect(
        isRequestAuthorized(
            new Request("http://localhost/api/users/me", {
                headers: { cookie: "local_auth_token=local-test" },
            }),
        ),
    ).toBe(true);
});
