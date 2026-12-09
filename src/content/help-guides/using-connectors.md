---
id: "using-connectors"
title: "Using Connectors"
category: "connectors"
date: "2026-11-05"
---

## Using Connectors

Connectors link Concierge to external tools so the AI can search, read, and act on data from those services directly in chat.

### Opening Connectors

- Click your **profile avatar** → **Settings** → **Capabilities** → **Connectors**
- Or type `/connectors` in the chat input as a shortcut
- You can also open the [Connectors page](/connectors) directly.

### Connection status and administrator setup

Each service has one card with its status and connection actions. **Setup needed** means an administrator still needs to configure the service; **Disabled by admin** means the service is paused for this deployment. **Reconnect needed** means you need to sign in again. Hosted services show **Reconnect** and **Disconnect** on the same card; custom servers stay in **Your custom connections**.

Administrators can open [Connector administration](/admin/connectors) from the Admin menu or the link on Connectors. Expand a service, follow its setup instructions, enter credentials, choose whether to allow it, and save. The page provides the OAuth callback URL, required fields, configuration sources, and optional policies. Google needs the OAuth client ID and secret, project number, and Picker API key. Enabling Drive search requires each user to grant the additional Google scope. The Google account domain restriction also applies to existing connections.

Saved secrets are masked and encrypted. Leave a password field blank to retain its current value; **Clear saved secret** removes it. **Use deployment default** restores the environment setting for a field. Changes apply to new web and background requests without a restart. If another administrator saves first, reload and review before saving your changes. Provider setup status checks configuration completeness; connect a test account to verify that the provider accepts the credentials and consent settings.

Disabling a service preserves user connections and stops new sign-ins and new assistant requests. A request already running may finish. Users can still disconnect. Hosted connectors work for scheduled assistants; Companion requires an awake, connected computer and does not support unattended jobs. Provider account permissions continue to apply. Google also offers per-assistant read, edit, and share controls.

Companion requires an existing relay and signed installers; the admin form configures their addresses and shared credentials. Custom MCP servers can register OAuth dynamically, or an administrator can add a registration with the exact MCP URL, issuer, authorization and token endpoints, scopes, and optional client secret.

### Google Drive and Docs

Use **Google Drive & Docs** at the top of Connectors to connect your Google account. Complete Google sign-in, then choose the files you want your assistants to use. Your administrator must enable this connection and Google's file picker first.

You can choose up to 100 files, including Google Docs and folders. Selecting a folder does not give access to all its existing contents. Removing a file from this list only removes Concierge's selection; it keeps the Google file. Documents remain in Google, with links back to the originals.

Ask an assistant to find a selected document, read a Google Doc or Word document, create a Google Doc, edit a specific passage, or add a document-level comment. For example: “Read this Google Doc and update the interview questions, preserving the rest of the brief.” Paste its Google link or use its name. Concierge checks the current document version before editing and asks the assistant to reread if someone has changed it.

If your administrator enables **Drive search**, you can grant access to search the Drive files your Google account can read. Selected-file mode searches selected filenames. Drive search can search filenames and content; select existing files separately to enable edits. Switching to selected-file mode limits Concierge to those selections.

Under **Access & activity**, choose a default access level and overrides for individual assistants: no access, read only, read and edit, or read/edit/share. These settings also apply to scheduled tasks. Sharing an assistant does not share your Google account. File sharing sends a Google notification to the named recipient and requires the share access level. Recent changes link to the affected documents.

Suggested edits and comments attached to specific text are available only when your administrator has enabled Google's review preview. If unavailable, Concierge will not replace a requested suggestion with a direct edit. Standard comments apply to the document as a whole.

Use **Reconnect** if Google access expires or is revoked. **Disconnect Google** removes Concierge's access locally and requests revocation from Google. If Google does not confirm revocation, remove Concierge from your Google account's connected apps. After an interrupted edit, check the original document before repeating the change.

### Other quick connections

| Connector                       | What it enables                                                    |
| ------------------------------- | ------------------------------------------------------------------ |
| **Atlassian JIRA & Confluence** | Search issues, create tickets, read and update Confluence pages    |
| **Slack**                       | Search messages, channels, and users in your workspace (read-only) |
| **GitHub**                      | Browse repositories, issues, pull requests, and code               |

These presets use OAuth: click **Connect**, complete sign-in in the browser window, and return to Concierge when prompted. Some presets may only be available after an administrator enables the required OAuth configuration for your environment.

### Applets: calling the Jira REST API directly

A Jira applet asks for its own Atlassian authorization the first time it needs Jira data. A connection in Settings authorizes the assistant’s MCP tools. You can reconnect either one without replacing the other grant.

**Applets** can use `ConciergeSDK.services.getAccessToken({ service: "atlassian" })` and then call Jira's Cloud REST API with the returned `metadata.baseUrl` and `Authorization` header. For **JQL issue search**, use **enhanced JQL search** at `/rest/api/3/search/jql` (`GET`, or `POST` with a JSON body for longer queries). Do **not** use legacy `GET`/`POST` `/rest/api/3/search` — that API was **removed** and responds with **410**. Read the official **[Issue search reference](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/)** and migration notice **[CHANGELOG-2046](https://developer.atlassian.com/changelog/#CHANGE-2046)** before implementing search so generated code stays current.

### Tools on your computer

Open **Get Concierge Companion** from your profile menu or the Companion card in Connectors. Sign in to Concierge to download the Mac or Windows installer. The Mac download works on Apple silicon and Intel. Windows installs for your account and opens the app when finished. Your operating system may ask you to confirm installation or opening the app.

On a Mac, start the copy in **Applications**. If macOS blocks the internal preview, open **System Settings → Privacy & Security** and select **Open Anyway** for Concierge Companion. If Keychain asks to remember this connection, choose **Always Allow**. For desktop access, choose **Connect and set up desktop control** when pairing, or **Set up desktop control** in Companion if already paired. If a permission switch is on and setup is still waiting, choose **Restart and check again**. If that permission still fails, choose **Renew permission and reopen** and approve it again in macOS.

Return to Concierge, select **Connect this computer** (or **Open Companion**), and approve the account shown in the companion. Your site and account are filled in automatically. Keep the page open: it updates when the computer is connected. If the setup link expires, select Open Companion again. An installed companion only needs the connect/open action and approval. Manual address and code entry remain under Advanced settings / Troubleshooting as a fallback.

Choose **Choose a folder** to share folders on your computer with Concierge. Each shared folder can be toggled between **Read only** (default for new folders) and **Can edit** right inside Companion. This connector is bundled: there are no commands, downloads, or JSON files to configure.

You can also opt in to **Shell commands (`LocalSSH`)** in Companion so assistants can run terminal commands on your computer, with three permission modes: **Always ask** (default, with a “Remember for this session” option), **Auto-approve** (a fast safety model approves clearly safe commands, asks you for risky ones, and blocks dangerous commands), or **Always allow**.

Under **Assistant access** on the Companion card in Concierge, your own assistants are allowed to use your computer by default while shared assistants require your explicit approval. This policy applies to all your paired computers. Search for an assistant to set its access. Saved exceptions stay in the list even after an assistant is archived or stops being shared with you. Select **Use default access** to remove an exception.

For other applications, add their MCP address under **Custom servers**. Local and private-network addresses automatically continue through Companion; approve the displayed address there. Use **Use this computer’s connection** for a hostname available only through your VPN. The app also accepts HTTPS cloud servers. Cloud presets keep using their existing connection independently of your computer.

HTTP and SSE are supported in Companion with a supplied bearer token. Interactive OAuth uses Concierge’s cloud connector flow. Advanced native settings allow reviewed JSON imports for local programs using stdio. The companion does not install Premiere or its MCP extension; those must already be installed.

After pairing, Companion starts at sign-in and runs in the background. Computer tools need the computer awake, online, and running the relevant app. Scheduled and unattended jobs use cloud connectors, not Companion. Saved server credentials stay encrypted on the computer; a token entered in web setup passes through an encrypted temporary setup record. Tool descriptions, arguments, and results pass through Cortex to fulfill your requests.

Signed customer builds download updates automatically and install them when you quit Companion. **Restart to update** is available when no tool is running. Internal preview builds do not update automatically.

Use the menu bar or system tray to pause the companion. **Disconnect** in Concierge removes that computer's authorization immediately. A tool already running in a local app may finish. If a connection drops during an edit, check the local app before retrying; Concierge does not automatically repeat the call.

### Custom MCP servers

You can add **any** MCP server that speaks HTTP (streamable HTTP), not only the presets above.

1. Open the Connectors dialog (`/connectors`)
2. Under **Custom servers**, click **Add server**
3. Enter a **name** (shown in **Your custom connections** exactly as you typed it)
4. Enter the **MCP URL** — the full endpoint (must start with `http://` or `https://`)
5. Choose how to authenticate:
    - Paste a **Bearer token** if that server gives you one
    - Or leave the token blank and click **Add & connect OAuth** to use OAuth 2.1
6. Complete the OAuth popup if prompted, or click **Add** to save the server without OAuth. For a private address, choose **Continue in Companion**, then approve it in the app.

Concierge also generates an internal ID from the name (lowercased, with non-alphanumeric characters changed to dashes), e.g. `custom-my-server`. If you reuse a name, a numeric suffix is added (`custom-my-server-2`, etc.) so nothing is overwritten.

For custom server OAuth, Concierge discovers the server's OAuth metadata, dynamically registers itself to get a client ID, and uses PKCE for the authorization-code exchange. Your administrator can instead configure a registered OAuth client for servers without dynamic registration. Newly connected OAuth servers can renew their access tokens automatically when the provider supports refresh tokens. Older custom connections may need one reconnect to enable renewal.

**Security:** Only add MCP servers you trust. Prefer **HTTPS**. Treat tokens like passwords.

### Connecting a cloud service

1. Open **Settings** → **Capabilities** → **Connectors**
2. Find the service under **Cloud services**
3. Click **Connect** and finish OAuth in the popup or redirect
4. If a preset ever asks for a token in the dialog, paste it and click **Save** (follow the on-screen link for “Get token” when shown)
5. The service card updates after sign-in. If needed, return to the page to refresh its status.

### Using a Connector in Chat

Once connected, just ask Concierge naturally:

- "Find all open JIRA tickets assigned to me"
- "Search Slack for messages about the Q2 report"
- "Show me the open pull requests in the design-system repo"

Concierge will use the connected service to fetch real data and include it in its response.

### Disconnecting a Connector

- Open **Settings** → **Capabilities** → **Connectors**
- Find the service card and choose **Disconnect**. Custom servers use the same **Disconnect** action.
- For Google, open **Access & activity** to disconnect or remove individual selected files.

### Tips

- Connectors are linked to your account and persist across sessions
- If a connector shows **Reconnect** or an expired state, open Connectors and connect again; to change the token for a custom server, remove it and add it again with the new token
- Custom MCP servers can use either a manually pasted Bearer token or OAuth 2.1 with dynamic client registration
- Connectors use the [Model Context Protocol (MCP)](https://modelcontextprotocol.io) under the hood

### Reconnecting a custom server from chat

If a custom OAuth connector has expired, you can ask Concierge to reconnect it. Complete the sign-in popup, then send another message to load the restored tools. Allow popups if your browser blocks the window. Closing the window, denying access, or timing out does not confirm a connection; try again or reconnect from the Connectors dialog. Custom servers that use a manually entered token still need their token updated in Connectors.

## Download Concierge Companion

Open [Get Concierge Companion](/companion) from your profile menu or the Companion card in Connectors. The page puts downloads, installation instructions, account pairing, and connected computers in one place. If a platform has no download yet, it says so; an administrator must publish its installer. Mac and Windows installers require organization signing before customer distribution.

## Upload files to Google Drive

Ask your assistant to upload a generated picture or file to Drive. It can use an item in your Concierge Files or Media library, a file reference returned by a Concierge tool, or a direct HTTPS download link. Add files from your computer to Files or attach them first. Give the assistant **Read and edit** access under Google Drive in Connectors. New uploads use the limited `drive.file` permission; you do not need to grant access to your whole Drive or select additional existing files. Select a destination folder only if you want the upload placed there.

Uploads support files up to 25 MiB. The assistant checks the uploaded size and checksum before returning the Drive link. Identical retries return the existing result. If an upload is interrupted, check its returned link before requesting another copy. Reconnect Google only when requested by the connector.

### Automatic OAuth renewal

Concierge renews custom OAuth connections before use in chat and background tasks when the service provides a refresh token. Connections created before version 4.1.26 need one reconnect to save the renewal endpoint. If access is revoked or renewal fails, reconnect from Connectors. Manually pasted Bearer tokens still need to be replaced when they expire.

For Amplitude, add `https://mcp.amplitude.com/mcp` (US) or `https://mcp.eu.amplitude.com/mcp` (EU) as a custom server and choose **Add & connect OAuth**. You need access to the Amplitude project and MCP access enabled for your organization.

If content continues below the panel, use **Scroll for more**, the scrollbar, or your usual touch/trackpad scroll. The dialog header stays visible.

If a custom service asks for authentication in chat, open **Connectors**, select the service and connect your account. Then retry the original request.
