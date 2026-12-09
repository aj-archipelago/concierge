// Shared catalog and setup schema. Values and secrets are resolved server-side.
const field = (key, env, label, options = {}) => ({
    key,
    env,
    label,
    ...options,
});
export const CONNECTOR_PROVIDERS = [
    {
        id: "google",
        name: "google_drive_title",
        icon: "google",
        description: "google_drive_description",
        setup: "connector_setup_google",
        callback: "/code/google-drive",
        setupUrl: "https://console.cloud.google.com/apis/credentials",
        fields: [
            field(
                "clientId",
                "GOOGLE_WORKSPACE_CLIENT_ID",
                "connector_client_id",
                { required: true },
            ),
            field(
                "clientSecret",
                "GOOGLE_WORKSPACE_CLIENT_SECRET",
                "connector_client_secret",
                { required: true, secret: true },
            ),
            field(
                "projectNumber",
                "GOOGLE_CLOUD_PROJECT_NUMBER",
                "connector_project_number",
                { required: true },
            ),
            field(
                "pickerApiKey",
                "GOOGLE_PICKER_API_KEY",
                "connector_picker_key",
                { required: true, secret: true },
            ),
            field(
                "allowedDomains",
                "GOOGLE_WORKSPACE_ALLOWED_DOMAINS",
                "connector_allowed_domains",
                { help: "connector_domains_help" },
            ),
            field(
                "searchEnabled",
                "GOOGLE_DRIVE_SEARCH_ENABLED",
                "connector_drive_search",
                { type: "boolean", help: "connector_search_help" },
            ),
            field(
                "reviewPreviewEnabled",
                "GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED",
                "connector_review_preview",
                { type: "boolean", help: "connector_review_help" },
            ),
        ],
    },
    {
        id: "atlassian",
        name: "Atlassian JIRA & Confluence",
        icon: "jira",
        description: "mcp_preset_atlassian_desc",
        setup: "connector_setup_atlassian",
        callback: "/code/jira",
        fields: [
            field(
                "clientId",
                "NEXT_PUBLIC_ATLASSIAN_CLIENT_ID",
                "connector_legacy_client_id",
            ),
            field(
                "clientSecret",
                "JIRA_CLIENT_SECRET",
                "connector_legacy_client_secret",
                { secret: true },
            ),
        ],
    },
    {
        id: "slack",
        name: "Slack",
        icon: "slack",
        description: "mcp_preset_slack_desc",
        setup: "connector_setup_slack",
        callback: "/api/auth/slack/callback",
        setupUrl: "https://api.slack.com/apps",
        fields: [
            field("clientId", "SLACK_CLIENT_ID", "connector_client_id", {
                required: true,
            }),
            field(
                "clientSecret",
                "SLACK_CLIENT_SECRET",
                "connector_client_secret",
                { required: true, secret: true },
            ),
        ],
    },
    {
        id: "github",
        name: "GitHub",
        icon: "github",
        description: "mcp_preset_github_desc",
        setup: "connector_setup_github",
        callback: "/code/github",
        setupUrl: "https://github.com/settings/developers",
        fields: [
            field("clientId", "GITHUB_CLIENT_ID", "connector_client_id", {
                required: true,
            }),
            field(
                "clientSecret",
                "GITHUB_CLIENT_SECRET",
                "connector_client_secret",
                { required: true, secret: true },
            ),
        ],
    },
    {
        id: "companion",
        name: "Concierge Companion",
        icon: "computer",
        description: "Your tools, wherever they run.",
        setup: "connector_setup_companion",
        fields: [
            field(
                "relayUrl",
                "CORTEX_COMPANION_RELAY_URL",
                "connector_relay_url",
                { required: true, type: "url" },
            ),
            field("adminKey", "COMPANION_ADMIN_KEY", "connector_relay_key", {
                required: true,
                secret: true,
            }),
            field(
                "namespace",
                "COMPANION_OWNER_NAMESPACE",
                "connector_namespace",
                { required: true },
            ),
            field(
                "downloadMac",
                "COMPANION_DOWNLOAD_MAC",
                "connector_download_mac",
                { type: "url" },
            ),
            field(
                "downloadWindows",
                "COMPANION_DOWNLOAD_WINDOWS",
                "connector_download_windows",
                { type: "url" },
            ),
            field(
                "internalPreview",
                "COMPANION_INTERNAL_PREVIEW",
                "companion_internal_preview_setting",
                { type: "boolean" },
            ),
        ],
    },
    {
        id: "custom",
        name: "Custom servers",
        icon: "plug",
        description: "connector_custom_description",
        setup: "connector_setup_custom",
        callback: "/code/mcp",
        fields: [],
    },
];

export const connectorProvider = (id) =>
    CONNECTOR_PROVIDERS.find((provider) => provider.id === id);
