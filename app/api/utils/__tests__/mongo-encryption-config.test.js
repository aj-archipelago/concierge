/** @jest-environment node */
import { validateMongoEncryptionConfig } from "../mongo-encryption-config.mjs";
test("hosted deployments fail closed without a valid encryption key", () => {
    expect(() =>
        validateMongoEncryptionConfig({ NODE_ENV: "production" }),
    ).toThrow();
    expect(() =>
        validateMongoEncryptionConfig({ WEBSITE_SITE_NAME: "dev" }),
    ).toThrow();
    expect(() =>
        validateMongoEncryptionConfig({ MONGO_ENCRYPTION_KEY: "bad" }),
    ).toThrow();
    expect(() =>
        validateMongoEncryptionConfig({
            NODE_ENV: "production",
            MONGO_ENCRYPTION_KEY: Buffer.alloc(96, 1).toString("base64"),
        }),
    ).not.toThrow();
    expect(() =>
        validateMongoEncryptionConfig({ NODE_ENV: "development" }),
    ).not.toThrow();
});
