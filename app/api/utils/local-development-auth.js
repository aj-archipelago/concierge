// Mock identities are for local development only. Hosted dev slots must use
// the same verified identity boundary as production, regardless of NODE_ENV.
export function isLocalDevelopmentAuthEnabled() {
    return (
        ["development", "test"].includes(process.env.NODE_ENV) &&
        !process.env.WEBSITE_SITE_NAME &&
        !process.env.WEBSITE_INSTANCE_ID
    );
}
