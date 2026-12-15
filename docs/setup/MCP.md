# MCP server for AI assistants

The time tracker has a Model Context Protocol (MCP) server at `/api/mcp`. An AI assistant that supports remote MCP servers, such as Claude Code, the Claude desktop app, Cursor or VS Code, connects to it and can then read hours, projects, clients and reports, and log and change time, for the person who connected it.

## Connect an assistant

In the app, open **Settings**, then **Connect an AI assistant**. Choose the assistant and the access, and press **Create connection**. The screen shows a command or a settings block with the server address and a new token in it. Copy it then: the token is shown once.

Each person connects their own assistant. A connection is an API token named for the assistant, such as "Claude Code connection". It is listed on the same screen, with its access and when it was last used, and **Disconnect** revokes it.

| Access | Scopes | What the assistant can do |
| --- | --- | --- |
| Read only | `reports:read` | Read time entries, projects, clients, tasks, people and reports that you can see in the app. |
| Read, and log time | `reports:read`, `time:write` | Also create, change and delete time entries and run timers. |
| Read and change everything I can | `reports:read` and each write scope your role may hold | Also create and change projects, tasks and clients (owner, admin, manager) and people, rates and teams (owner, admin). |

**Include billable rates and fees** adds `rates:read`. No scope reads cost, margin or cost rates.

To connect by hand, give the assistant the address `https://<your host>/api/mcp` and the header `Authorization: Bearer <token>`, with a token from **Settings**, **API tokens** or from the connect screen.

## Sign in from the assistant (OAuth)

An assistant that connects with OAuth, such as a custom connector in Claude, needs only the server address, `https://<your app>/api/mcp`. Nobody copies a token.

1. Add the address in the assistant. In Claude for Team or Enterprise an owner adds it once as a custom connector for the organization, and each person then connects their own.
2. The assistant opens the tracker's **Connect** page. The person signs in with their usual sign-in, chooses the workspace and the access, and presses **Allow**.
3. The assistant is connected as that person. The connection is listed under **Connections** as "<assistant> connection", and **Disconnect** revokes it.

Access is per person. The connection is an API token of the person who pressed Allow, with the scopes of the access they chose, so their role decides what it reads and changes, as for a connection made on the screen. When the person is archived or removed, or their role is lowered, the connection loses that access with them. An organization-wide connector gives nobody access they do not have in the app.

How it works, for someone running their own installation:

| Step | Address | Notes |
| --- | --- | --- |
| Discovery | `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server` | RFC 9728 and RFC 8414. |
| Registration | `POST /api/oauth/register` | Dynamic client registration (RFC 7591). Public clients only: no client secret. Redirect addresses are https, `http://localhost` or an app's own scheme. 20 registrations per hour per address. |
| Approval | `/oauth/authorize` | Authorization code with PKCE (S256 required). A request with any error is shown on the page and never redirected. The page leads with the website the request returns to, which is checked, and shows the assistant's name as the name it gave itself, which is not. |
| Token | `POST /api/oauth/token` | The code is valid for 5 minutes and once. The answer is a workspace API token as the access token. |

The access token does not expire and there is no refresh token: it is valid until it is revoked, like a token made on the API tokens screen. Set `APP_URL` to the app's public address so the metadata names it. The tables are in migrations `0064_mcp_oauth.sql` and `0065_oauth_codes_by_member.sql`.

Tested with the flow above from a script and a browser. Not yet tested inside Claude's or another vendor's connector screen.

## What a connection can do

A connection acts as the person who created it. Each tool call runs the matching endpoint of the Harvest-compatible API (`/api/v2`, [docs/api/README.md](../api/README.md)) through the same code as an HTTP request, so the token's scopes, the person's role, row-level security in the database, the rate limits and the audit log of writes all apply as they do there. The connection stops working when it is disconnected, or when the person is archived, removed or given a lower role.

There is one tool for each supported endpoint, 61 in all, named for what it does: `list_time_entries`, `create_time_entry`, `update_time_entry`, `delete_time_entry`, `stop_time_entry`, `list_projects`, `create_project`, `list_clients`, `report_time_clients`, `report_project_budget` and so on. A tool's inputs are the endpoint's path, query and body parameters. A connection is shown only the tools its scopes allow: a read only connection lists no tool that writes.

Lists return 100 records per page from this server unless the call names `per_page` (up to 2000); the result's `next_page` says whether there is more.

## Protocol

- Transport: MCP over HTTP (Streamable HTTP), one JSON-RPC 2.0 message or a batch of up to 20 per `POST`, answered as JSON. The server keeps no session and sends no messages of its own, so `GET` answers 405.
- Protocol versions: `2025-06-18`, `2025-03-26` and `2024-11-05`.
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Notifications are accepted with 202.
- Authentication: `Authorization: Bearer <token>` on each request. A missing, unknown or revoked token is 401 with a `WWW-Authenticate: Bearer` header. The token names its workspace, so no account id is sent.
- Limits: 100 requests in 15 seconds per token, and the `/api/v2` limits on each tool call. Over a limit is 429 with `Retry-After`. A body is at most 256 KB.
- A tool call the endpoint refuses (a closed month, a missing note, a role that may not do it) returns a tool result with `isError` true and the endpoint's message, so the assistant can read why.

An assistant with no token gets the same 401, and its `WWW-Authenticate` header names the OAuth metadata, so an assistant that signs people in starts there. See "Sign in from the assistant" below.

## Check it from a terminal

```sh
curl -s https://<your host>/api/mcp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Code

- `src/domain/oauth/oauth.ts`, `src/server/oauth/flow.ts`: OAuth sign-in for assistants. `src/app/oauth/authorize`: the approval page.

- `src/domain/mcp/tools.ts`: the tools, generated from the route table in `src/domain/harvest-api/routes.ts`. A new supported endpoint becomes a tool with no other change.
- `src/server/mcp/serve.ts`: the token check, the protocol messages and running a tool call.
- `src/app/api/mcp/route.ts`: the route.
- `src/app/w/[slug]/settings/connect/`: the connect screen and the setup text for each assistant.
