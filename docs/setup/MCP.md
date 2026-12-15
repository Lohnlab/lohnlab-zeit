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

This server has no OAuth sign-in. An assistant that only connects with OAuth and takes no header, such as a custom connector added in the Claude or ChatGPT web apps, cannot connect to it yet.

## Check it from a terminal

```sh
curl -s https://<your host>/api/mcp \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Code

- `src/domain/mcp/tools.ts`: the tools, generated from the route table in `src/domain/harvest-api/routes.ts`. A new supported endpoint becomes a tool with no other change.
- `src/server/mcp/serve.ts`: the token check, the protocol messages and running a tool call.
- `src/app/api/mcp/route.ts`: the route.
- `src/app/w/[slug]/settings/connect/`: the connect screen and the setup text for each assistant.
