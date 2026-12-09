# Google Drive and Docs connectors

Google Drive uses a registered Google OAuth web client and the standard Drive v3 / Docs v1 APIs. It does not require Google's MCP Developer Preview. Cortex discovers the `GoogleDrive` tool and calls the existing Concierge `/api/agent-tools` gateway with the run's user/entity capability. Refresh tokens and client secrets stay on the Concierge server. Google Picker receives a short-lived access token through a dedicated authenticated, non-cacheable endpoint; do not put that response in telemetry.

## Configuration

Admins now manage all providers at **Admin → Connector administration** (`/admin/connectors`). The user page (`/connectors`) links there only for admins. Configure Google, Slack, GitHub, legacy Atlassian credentials, Companion relay/downloads, and registered MCP OAuth clients in the same UI. New Atlassian MCP connections still use dynamic registration.

Settings are shared through a reserved internal document in `connectorconnections`, protected by the existing CSFLE schema and an additional authenticated AES-256-GCM envelope derived from `MONGO_ENCRYPTION_KEY`. Every web/worker must use the same database and 96-byte base64 key. The app refuses admin writes without that key. No new collection is needed beyond the storage preparation below. Do not rotate the encryption key without migrating this envelope as well as the existing database encryption keys.

Saved fields override deployment variables; unset fields inherit them. Empty secret inputs retain the value; explicit clearing stores an empty override. A field can be reset to its deployment default. Admin responses return secret-presence flags only. Writes require the admin role, a same-origin request, and the current revision under the existing Redis lease. Configuration is read on new requests without a process-local cache. Disabling a provider blocks new sign-ins and Google operations, excludes its MCP tools from new interactive/background runs, and blocks applet token/Slack send access. A running request or previously issued external token can remain valid; disabling is not provider-side token revocation. Disconnect remains available. Google domain restrictions are rechecked before token use.

Provider status confirms required fields are present; it does not validate credentials with the provider. The operator still enables APIs and obtains OAuth clients in the provider console, and provisions Companion relay/installers. Admin forms display exact callback URLs and setup instructions. Use the account canary below before wider rollout.

The environment variables below remain supported as deployment defaults.

Create separate development and production OAuth clients in the chosen Google Cloud project. Enable Google Drive API, Google Docs API, and Google Picker API. Configure the consent screen for the intended Workspace organization; external audiences and broader scopes have separate Google verification requirements. Register the app with Workspace administration where required.

| Setting                                   | Purpose                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_WORKSPACE_CLIENT_ID`              | Registered OAuth web application client ID.                                                                   |
| `GOOGLE_WORKSPACE_CLIENT_SECRET`          | Server-only client secret.                                                                                    |
| `GOOGLE_CLOUD_PROJECT_NUMBER`             | Numeric project number used by Picker; same project as the OAuth client.                                      |
| `GOOGLE_PICKER_API_KEY`                   | Picker browser key; restrict it to Google Picker API and the deployment's HTTP referrers.                     |
| `GOOGLE_DRIVE_SEARCH_ENABLED=true`        | Optional administrator opt-in for full Drive search. Default false.                                           |
| `GOOGLE_WORKSPACE_ALLOWED_DOMAINS`        | Optional comma-separated Google account email domains. The identity comes from authenticated Google userinfo. |
| `GOOGLE_DOCS_REVIEW_PREVIEW_ENABLED=true` | Optional, only after Google has enabled its review Developer Preview for this project. Default false.         |
| `NEXT_PUBLIC_APP_URL`                     | Canonical deployment origin; used to build the OAuth callback.                                                |
| `CONCIERGE_AGENT_TOOLS_URL`               | Existing Cortex configuration: absolute Concierge `/api/agent-tools` URL.                                     |

Register `<NEXT_PUBLIC_APP_URL>/<base-path-if-any>/code/google-drive` as the exact authorized redirect URI. Configure each web deployment with its own origin/client; configure the matching web and workers with the same Google credentials and Redis/Mongo storage. Allow the web application to load `https://apis.google.com/js/api.js` and Google's Picker frames. No Exchange or Microsoft app registration is needed for this implementation.

Selected-file mode requests `openid email profile` and `https://www.googleapis.com/auth/drive.file`. Optional Drive search adds `https://www.googleapis.com/auth/drive.readonly`. OAuth uses state, PKCE, offline access, and explicit account selection. The actual granted scopes are checked. Switching Google identities clears the selected-file list. Switching back to selected mode limits Concierge reads locally even if an earlier broader Google grant remains; disconnect and remove the app in Google to revoke that grant entirely.

## Storage preparation

Before enabling Google credentials, provision `connectorconnections` and `connectoractivities` in the deployment's application database. Runtime Mongo configuration disables automatic collection and index creation. Keep the unique `_id` indexes; connection IDs and write-receipt IDs depend on them. Use unsharded collections with the database's existing throughput policy: these models update by `_id` and do not carry a separate shard key. A sharded deployment needs additional routing changes and qualification.

Apply these indexes through the deployment's normal database administration connection (a plain metadata client, not the CSFLE-wrapped application client):

```javascript
db.connectorconnections.createIndex({ userId: 1 });
db.connectoractivities.createIndex({ userId: 1 });
db.connectoractivities.createIndex({ userId: 1, provider: 1, createdAt: -1 });
db.connectoractivities.createIndex({ createdAt: -1 });
```

The last index supports Cosmos's single-field activity sorting. Verify both collections and their indexes before connecting an account. Set `MONGO_ENCRYPTION_KEY` and the existing encryption runtime configuration on every web/worker process; without that key the application's existing database layer uses plaintext. Do not index the encrypted credentials, settings, or receipt details. This feature does not provision cloud storage or change throughput automatically.

## Behavior and boundaries

- Connect through Settings → Capabilities → Connectors, or `/connectors`. Finish sign-in and choose files in Google's picker. The picker runs in a separate window so enclosing dialogs cannot trap its focus.
- Users can select up to 100 documents/files/folders. A selected folder does not authorize its existing children. Selected mode searches selected filenames; Drive search uses Google filename/content search, shared-drive support, pagination, and incomplete-search indicators.
- Existing-file edits require a local file selection and Google permission, including in broad search mode. The selection endpoint verifies Google's `isAppAuthorized` value. Removing a selection keeps the original file.
- Assistant access levels are none, read, edit, and share, with a default plus overrides. Share includes editing and sends a Google notification to the named recipient. Public-link sharing and ownership transfer are absent. Policies are rechecked server-side for interactive and background work.
- Native Docs reads preserve structure, document tabs and revision IDs. Edits use `requiredRevisionId`; stale edits fail so the assistant can reread and reconcile. Plain text and Word `.docx` reads are also supported. Other file types return metadata and the source link; PDF extraction, Sheets/Slides editing, background indexing, and cloud-folder watches are not implemented here.
- Standard comments and replies use the Drive API and are document-level. Anchored/assigned comments and suggestion-mode edits require Google's review preview. Unavailable suggestions are never substituted with direct edits.
- Google reads bypass the generic tool result cache. Every read checks the current connection and provider permissions. Source content is not indexed or copied into a shared knowledge collection by this connector.
- The new `connectorconnections.credentials`, `connectorconnections.settings`, and `connectoractivities.details` fields use the existing Mongo CSFLE key. Deploy the updated schema map to every web/worker process that accesses them. Connection identity is a deterministic hash of user ID and provider; user profile serialization does not include credentials.
- A Redis lease serializes token renewal, consent, policies and disconnect. Google operations have bounded network time. Disconnect removes local authority before attempting provider revocation; a provider failure is reported explicitly.
- Writes use persistent request-key receipts scoped to user, assistant and conversation/task. A partial create retains the created file link. Uncertain requests are not automatically repeated. This does not provide a transaction with Google: inspect the original file after an interrupted change.

## Registered OAuth for custom MCP connectors

`MCP_OAUTH_CLIENTS` optionally supplies administrator registrations keyed by exact MCP URL:

```json
{
    "https://mcp.example.com/mcp": {
        "clientId": "registered-client-id",
        "clientSecret": "server-only-secret",
        "issuer": "https://auth.example.com",
        "authorizationEndpoint": "https://auth.example.com/authorize",
        "tokenEndpoint": "https://auth.example.com/token",
        "scopes": ["read", "offline_access"]
    }
}
```

This uses `client_secret_post` when a secret is supplied. Servers requiring another client authentication method need an adapter. Other custom servers retain dynamic registration. Newly connected custom OAuth servers persist their validated token endpoint and can refresh automatically. Older custom connections without that metadata need one reconnect. Existing Atlassian refresh behavior remains supported.

## Qualification before activation

Run focused Google client/OAuth/tool/route and MCP regression tests, frontend connection tests, and the Cortex Google tool tests. Run Concierge precommit before a final push. Inspect populated English/Arabic, light/dark, desktop/mobile states.

With a configured test account, verify sign-in, selected-file Picker grants, a second account being denied access, Drive search consent, a read/create/edit/comment cycle, a concurrent human edit, expiry/renewal, disconnect/reconnect, and a scheduled assistant run. Test with disposable documents. Code/unit/UI verification is not evidence of production activation or successful Google consent.

References: [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [Docs batchUpdate](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/batchUpdate), [Google's API discovery schema](https://docs.googleapis.com/$discovery/rest?version=v1).

### Binary uploads

`GoogleDrive` supports `upload_file` with `source` (exactly one of `fileId`, `mediaId`, `blobPath`, or direct HTTPS `url`), `name`, `mimeType`, optional selected `folderId`, and `requestKey`. Concierge resolves saved IDs against the executing user and blob references against that user's storage. Sources are fetched with pinned public DNS, no credentials or redirects, a 30-second deadline, and a 25 MiB cap.

Uploads require edit access and `drive.file`. Google resumable `files.create` sends actual bytes. A pre-generated Drive ID is persisted before upload; the activity receipt prevents automatic duplication after uncertain responses. Success requires a fresh metadata read with matching size and MD5. This checksum verifies transfer integrity, not file trust. Uploaded files join the selected-files list. No automatic public sharing or scope expansion occurs.
