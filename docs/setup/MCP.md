# MCP server for AI assistants

The time tracker has a Model Context Protocol (MCP) server at `/api/mcp`. An AI assistant that supports remote MCP servers, such as Claude Code, the Claude desktop app, Cursor or VS Code, connects to it and can then read hours, projects, clients and reports, and log and change time, for the person who connected it.

## Connect an assistant

In the app, open **Konnektoren** in the left menu. Under **LohnLab Zeit woanders nutzen** press **Einrichten**. Copy the server address, pick your assistant, and sign in when the assistant asks. If sign-in does not work, create a key on the same page. The key is shown once.

Each person connects their own assistant. A connection is an API token named for the assistant, such as "Claude Code connection". It is listed on the same screen, with its access and when it was last used, and **Disconnect** revokes it.

| Access | Scopes | What the assistant can do |
| --- | --- | --- |
| Read only | `reports:read` | Read time entries, projects, clients, tasks, people and reports that you can see in the app. |
| Read, and log time | `reports:read`, `time:write` | Also create, change and delete time entries and run timers. |
| Read and change everything I can | `reports:read` and each write scope your role may hold | Also create and change projects, tasks and clients (owner, admin, manager) and people, rates and teams (owner, admin). |

**Include billable rates and fees** adds `rates:read`. No scope reads cost, margin or cost rates.

To connect by hand, give the assistant the address `https://<your host>/api/mcp` and the header `Authorization: Bearer <token>`, with a token from **Settings**, **API tokens** or from **Key erstellen** under Konnektoren, Einrichten.

## Sign in from the assistant (OAuth)

An assistant that connects with OAuth, such as a custom connector in Claude, needs only the server address, `https://<your app>/api/mcp`. Nobody copies a token.

In Claude (web, desktop app and Cowork), for one person:

1. Open **Customize**, then **Connectors**. Click **+ Add**, then **Add custom connector**.
2. Paste the server address and click **Continue**.
3. Under **Sign-in method** choose **OAuth**, then **Automatic registration (DCR)**. Click **Add**.
4. Click **Connect**. The tracker's **Connect** page opens: sign in with your usual sign-in, choose the workspace and the access, and press **Allow**.

For a Claude Team or Enterprise organization, an owner adds it once:

1. Open **Organization settings**, then **Connectors**, and click **Add**.
2. Hover over **Custom**, select **Web**, paste the server address and click **Continue**.
3. Choose **OAuth**, then **Automatic registration (DCR)**, and click **Add**.
4. Each person opens **Connectors** in Claude and clicks **Connect** on it, then signs in and presses **Allow** in the tracker.

Claude's other sign-in choices do not work with this server: it has no client metadata document support ("Claude's OAuth client (CIMD)"). Claude's **API key** choice does work with a token from the connect screen, sent as an `Authorization: Bearer` header. Claude reaches the server from Anthropic's network, so the app must be on the public internet on port 443.

The connection is listed in the tracker under **Connections** as "<assistant> connection", and **Disconnect** revokes it.

Every way to connect:

| Assistant | How | Where the steps are |
| --- | --- | --- |
| Claude (web, desktop app, Cowork) | Sign-in, or a token as an API key | Above, and on the connect screen under **Claude (connector with sign-in)** |
| Claude organization (Team, Enterprise) | Sign-in, added once by an owner | Above |
| Claude Code | Token: `claude mcp add --transport http ... --header`. Or sign-in: add it with no header, then run `/mcp` and authenticate | Connect screen |
| Claude desktop app, by config file | Token, through `mcp-remote` | Connect screen |
| Cursor | Token in `~/.cursor/mcp.json` | Connect screen |
| VS Code | Token in `.vscode/mcp.json` | Connect screen |
| Another assistant | Token as an `Authorization: Bearer` header, or OAuth with dynamic registration and PKCE | Connect screen, and the table below |

Access is per person. The connection is an API token of the person who pressed Allow, with the scopes of the access they chose, so their role decides what it reads and changes, as for a connection made on the screen. When the person is archived or removed, or their role is lowered, the connection loses that access with them. An organization-wide connector gives nobody access they do not have in the app.

How it works, for someone running their own installation:

| Step | Address | Notes |
| --- | --- | --- |
| Discovery | `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server` | RFC 9728 and RFC 8414. |
| Registration | `POST /api/oauth/register` | Dynamic client registration (RFC 7591). Public clients only: no client secret. Redirect addresses are https, `http://localhost` or an app's own scheme. 20 registrations per hour per address. |
| Approval | `/oauth/authorize` | Authorization code with PKCE (S256 required). A request with any error is shown on the page and never redirected. The page leads with the website the request returns to, which is checked, and shows the assistant's name as the name it gave itself, which is not. |
| Token | `POST /api/oauth/token` | The code is valid for 5 minutes and once. The answer is a workspace API token as the access token. |

The access token does not expire and there is no refresh token: it is valid until it is revoked, like a token made on the API tokens screen. Set `APP_URL` to the app's public address so the metadata names it. The tables are in migrations `0064_mcp_oauth.sql` and `0065_oauth_codes_by_member.sql`.

The token setups for Claude Code were tested with Claude Code. Sign-in was tested with a script and a browser that follow the OAuth steps. It is not yet tested inside Claude's connector screen, Claude Code's `/mcp` sign-in, Cursor or VS Code; Claude's steps are from its help page as read on 2026-12-15.

## What a connection can do

A connection acts as the person who created it. Harvest tools run the matching endpoint of the Harvest-compatible API (`/api/v2`, [docs/api/README.md](../api/README.md)) through the same code as an HTTP request. App tools call the same server actions the screens use, as that person, under row-level security. The token's scopes, the person's role, rate limits and write audit (for Harvest writes) all apply. The connection stops working when it is disconnected, or when the person is archived, removed or given a lower role.

There is one Harvest tool for each supported `/api/v2` endpoint, 61 in all, named for what it does: `list_time_entries`, `create_time_entry`, `update_time_entry`, `delete_time_entry`, `stop_time_entry`, `list_projects`, `create_project`, `list_clients`, `report_time_clients`, `report_project_budget` and so on. A tool's inputs are the endpoint's path, query and body parameters.

App tools cover workspace admin work that is not on `/api/v2`:

| Area | Tools | Scope |
| --- | --- | --- |
| Retainers | `create_retainer_project`, `list_retainer_terms`, `add_retainer_terms`, `update_retainer_terms` | read: `reports:read`; writes: `projects:write` |
| Contracts | `list_contracts`, `create_contract`, `renew_contract`, `end_contract` | same |
| Months | `list_closed_months`, `close_month`, `reopen_month` | same (close/reopen need admin in the app) |
| Reports | `report_retainers`, `report_hours` | `reports:read` |
| Billing grid | `list_project_billings`, `upsert_project_billing` | read / `projects:write` (admin in the app) |
| Structure | `change_project_type`, project and task group CRUD, `set_client_parent` | same |
| Holidays | `list_holidays`, `add_holiday`, `add_statutory_holidays` | same |
| Settings | `get_workspace_settings`, `update_workspace_settings` (timezone, notes required, billable target) | same |
| Notices | `list_notice_settings`, `list_notices`, `dismiss_notice` | same |
| HubSpot | `hubspot_status`, `search_hubspot`, `list_hubspot_pipelines`, `resolve_hubspot`, `create_client_from_hubspot`, `create_project_from_hubspot`, `link_client_to_hubspot`, `link_project_to_hubspot` | read: `reports:read`; writes: `projects:write` |

A connection is shown only the tools its scopes allow: a read only connection lists no tool that writes. **Read and change everything I can** includes `projects:write`, so an owner, admin or manager sees the app write tools their role may actually run.

App tools accept record ids as UUIDs from the app, or (for clients, projects and people) the positive integer ids from Harvest list tools such as `list_projects`.

Harvest lists return 100 records per page from this server unless the call names `per_page` (up to 2000); the result's `next_page` says whether there is more.

## Protocol

- Transport: MCP over HTTP (Streamable HTTP), one JSON-RPC 2.0 message or a batch of up to 20 per `POST`, answered as JSON. The server keeps no session and sends no messages of its own, so `GET` answers 405.
- Protocol versions: `2025-06-18`, `2025-03-26` and `2024-11-05`.
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Notifications are accepted with 202.
- `initialize` names the product in `serverInfo` and points `icons` at the square mark (`/brand/icon.png` on this host). The OAuth metadata carries the same mark as `logo_uri`. `/favicon.ico` and `/favicon.png` serve that mark as well.
- Authentication: `Authorization: Bearer <token>` on each request. A missing, unknown or revoked token is 401 with a `WWW-Authenticate: Bearer` header. The token names its workspace, so no account id is sent.
- Limits: 100 requests in 15 seconds per token, and the `/api/v2` limits on each tool call. Over a limit is 429 with `Retry-After`. A body is at most 256 KB.
- A tool call the endpoint or app action refuses (a closed month, a missing note, a role that may not do it) returns a tool result with `isError` true and the message, so the assistant can read why.

An assistant with no token gets the same 401, and its `WWW-Authenticate` header names the OAuth metadata, so an assistant that signs people in starts there. See "Sign in from the assistant" below.

## Check it from a terminal

```sh
curl -s https://<your host>/api/mcp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Code

- `src/domain/oauth/oauth.ts`, `src/server/oauth/flow.ts`: OAuth sign-in for assistants. `src/app/oauth/authorize`: the approval page.

- `src/domain/mcp/tools.ts`: Harvest tools, generated from the route table in `src/domain/harvest-api/routes.ts`. A new supported endpoint becomes a tool with no other change.
- `src/domain/mcp/app-tools.ts`: app tools (retainers, contracts, months, billing, groups, holidays, settings, notices).
- `src/server/mcp/app-call.ts`: runs an app tool as the token's person.
- `src/server/mcp/serve.ts`: the token check, the protocol messages and running a tool call.
- `src/app/api/mcp/route.ts`: the route.
- `src/app/w/[slug]/connectors/`: the connectors page. **LohnLab Zeit woanders nutzen** is the MCP connector used from an assistant. **In LohnLab Zeit anschließen** holds calendars, HubSpot and Asana.
- `src/app/w/[slug]/connectors/mcp/`: the setup page, with the server address, the steps for each assistant and the person's connections. `/w/<slug>/mcp` redirects here. `src/app/w/[slug]/mcp/McpScreen.tsx` is the screen. `src/app/w/[slug]/settings/connect/` keeps the access levels and redirects to the setup page.
