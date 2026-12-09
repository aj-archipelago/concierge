export function validateMongoEncryptionConfig(env = process.env) {
    const value = env.MONGO_ENCRYPTION_KEY;
    if (!value) {
        if (env.NODE_ENV === "production" || env.WEBSITE_SITE_NAME)
            throw new Error(
                "MONGO_ENCRYPTION_KEY is required for hosted deployments",
            );
        return;
    }
    if (
        !/^[A-Za-z0-9+/]+={0,2}$/.test(value) ||
        Buffer.from(value, "base64").length !== 96
    )
        throw new Error(
            "MONGO_ENCRYPTION_KEY must be a base64-encoded 96-byte key",
        );
}
