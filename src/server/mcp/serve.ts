import { createHash } from "node:crypto";
import { appToolDef } from "@/domain/mcp/app-tools";
import { MCP_PER_PAGE, toolDef, toolRequest, toolsFor } from "@/domain/mcp/tools";
import { brandLogoUri } from "@/domain/oauth/oauth";
import { readBounded, type Identity, type Reply } from "../harvest-api/admit";
import { createRateLimiter, type RateLimiter } from "../assistant/rate-limit";
import type { AppCallResult } from "./app-call";

// The MCP server at /api/mcp (docs/setup/MCP.md): Model Context Protocol over HTTP, one JSON-RPC
// message (or a batch) per POST, answered as JSON, with no session kept between requests.
//
//   1. The client sends a workspace API token: Authorization: Bearer tt_... The token names its
//      workspace, so no account id is sent. No token, or one that is unknown or revoked, is 401.
//   2. tools/list returns the tools the token's scopes allow (Harvest /api/v2 tools plus app tools).
//   3. tools/call for a Harvest tool builds the /api/v2 request and runs it through deps.call
//      (serveHarvest). An app tool runs through deps.runApp (server actions as the token's person).
//
// No I/O but deps, so the tests run it with fakes.

export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const BODY_MAX_BYTES = 256 * 1024;
const TOKEN = /^tt_[A-Za-z0-9_-]{20,100}$/;

export type McpDeps = {
  identity(hash: string): Promise<Identity | null>;
  /** Runs one /api/v2 request. */
  call(request: Request): Promise<Reply>;
  /** Runs one app tool (retainers, contracts, months, billing, groups, …). */
  runApp?(id: Identity, name: string, args: unknown): Promise<AppCallResult>;
  limiter?: RateLimiter;
  serverName?: string;
  /** Square product mark, a path on this origin or an absolute URL. Default: /brand/icon.png. */
  serverIconUrl?: string;
  /** The app's public origin, for the OAuth metadata address in a 401. Default: the request's. */
  origin?: string;
};

export type McpReply = { status: number; body: unknown; headers: Record<string, string> };

type Rpc = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

const limiter = createRateLimiter(100, 15_000);

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });

// The 401 names the OAuth protected resource metadata (RFC 9728), so an assistant with no token
// finds where to sign the person in (src/app/oauth/authorize).
function unauthorized(message: string, origin: string): McpReply {
  return {
    status: 401,
    body: { error: "invalid_token", error_description: message },
    headers: { "WWW-Authenticate": `Bearer realm="mcp", error="invalid_token", resource_metadata="${origin}/.well-known/oauth-protected-resource"` },
  };
}

function serverIcon(origin: string, markUrl: string) {
  const src = brandLogoUri(origin, markUrl);
  const path = src.split("?")[0].toLowerCase();
  if (path.endsWith(".svg")) return { src, mimeType: "image/svg+xml", sizes: ["any"] };
  return { src, mimeType: "image/png", sizes: ["512x512"] };
}

function instructions(id: Identity): string {
  const writes = id.scopes.filter((s) => s.endsWith(":write") && s !== "usage:write");
  return [
    `Time tracking for the workspace ${id.slug}. The tools act as the person who created the token, with the ${id.role} role: they read and change only what that person can in the app.`,
    writes.length > 0 ? `This token can write (${writes.join(", ")}).` : "This token is read only.",
    "Records are named by integer ids. Find ids with the list tools (list_clients, list_projects, list_tasks, list_users) before a call that needs one; get_me returns the token's person.",
    "To log time call create_time_entry with project_id, task_id, spent_date and hours. The task must be on the project's task list: list_project_task_assignments shows it.",
    `To read hours with notes for a client in a period call list_time_entries with client_id, from and to. Lists return ${MCP_PER_PAGE} records per page; read next_page in the result for more.`,
    "Dates are YYYY-MM-DD in the workspace time zone. Hours are decimal, such as 1.5.",
    "App tools (create_retainer_project, close_month, report_retainers, upsert_project_billing, and others) use the same person's role as in the app. Prefer UUIDs from those tools, or Harvest integer ids from list_projects and list_clients where a tool accepts either.",
    "When HubSpot is connected, call search_hubspot before inventing a client or project name, then create_client_from_hubspot or create_project_from_hubspot with the HubSpot id. Do not guess a type or retainer terms.",
  ].join(" ");
}

function errorText(status: number, body: unknown): string {
  if (typeof body === "string") return body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || `The request failed (${status}).`;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const message = b.message ?? b.error_description ?? b.error;
    if (typeof message === "string" && message) return status === 404 && message === "Not Found" ? "Not found: no record with that id that this token's person can read." : message;
  }
  return `The request failed (${status}).`;
}

async function callTool(request: Request, auth: string, id: Identity, params: unknown, deps: McpDeps) {
  const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
  const fail = (text: string) => ({ result: { content: [{ type: "text", text }], isError: true } });
  const name = typeof p.name === "string" ? p.name : "";

  const app = appToolDef(name);
  if (app) {
    if (!id.scopes.includes(app.scope)) {
      return fail(`This connection does not have the ${app.scope} scope. Create a connection with it under Konnektoren in the menu.`);
    }
    if (!deps.runApp) return fail("App tools are not available on this server.");
    const out = await deps.runApp(id, name, p.arguments);
    if (!out.ok) return fail(out.error);
    return { result: { content: [{ type: "text", text: out.text }] } };
  }

  const def = toolDef(name);
  if (!def) return { protocolError: `Unknown tool: ${String(p.name)}` };
  if (!id.scopes.includes(def.route.scope)) {
    return fail(`This connection does not have the ${def.route.scope} scope. Create a connection with it under Konnektoren in the menu.`);
  }
  const built = toolRequest(def, p.arguments);
  if (!built.ok) return fail(built.error);
  const url = new URL(built.request.path, new URL(request.url).origin);
  for (const [k, v] of built.request.query) url.searchParams.set(k, v);
  const client = (request.headers.get("user-agent") ?? "").slice(0, 120);
  const inner = new Request(url, {
    method: built.request.method,
    headers: {
      Authorization: auth,
      "Harvest-Account-Id": String(id.account_id),
      "User-Agent": `MCP${client ? ` (${client})` : ""}`,
      ...(built.request.body ? { "Content-Type": "application/json" } : {}),
    },
    body: built.request.body ? JSON.stringify(built.request.body) : undefined,
  });
  const r = await deps.call(inner);
  if (r.status >= 400) return fail(errorText(r.status, r.body));
  const text = r.body === null || r.body === undefined || r.body === "" ? "Done." : typeof r.body === "string" ? r.body : JSON.stringify(r.body);
  return { result: { content: [{ type: "text", text }] } };
}

async function answer(request: Request, auth: string, id: Identity, msg: Rpc, deps: McpDeps, origin: string): Promise<unknown | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError((msg as Rpc | null)?.id, -32600, "Invalid request.");
  }
  // A message without an id is a notification: it gets no answer.
  const notification = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case "initialize": {
      const asked = (msg.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
      return rpcResult(msg.id, {
        protocolVersion: typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "time-tracker",
          title: deps.serverName ?? "Time tracker",
          version: "1.0.0",
          websiteUrl: origin,
          icons: [serverIcon(origin, deps.serverIconUrl ?? "/brand/icon.png")],
        },
        instructions: instructions(id),
      });
    }
    case "ping":
      return notification ? null : rpcResult(msg.id, {});
    case "tools/list":
      return rpcResult(msg.id, { tools: toolsFor(id.scopes) });
    case "tools/call": {
      const out = await callTool(request, auth, id, msg.params, deps);
      if (notification) return null;
      return "protocolError" in out ? rpcError(msg.id, -32602, out.protocolError as string) : rpcResult(msg.id, out.result);
    }
    default:
      if (notification || msg.method.startsWith("notifications/")) return null;
      return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function serveMcp(request: Request, deps: McpDeps): Promise<McpReply> {
  const headers: Record<string, string> = {};
  if (request.method !== "POST") {
    // This server sends no messages of its own, so there is no stream to open with GET.
    return { status: 405, body: { error: "method_not_allowed", error_description: "Send JSON-RPC messages with POST." }, headers: { Allow: "POST" } };
  }
  const origin = deps.origin ?? new URL(request.url).origin;
  const auth = (request.headers.get("authorization") ?? "").trim();
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  if (!m) return unauthorized("Sign in through your assistant, or send a workspace API token: Authorization: Bearer <token>. Create one under Konnektoren in the menu.", origin);
  if (!TOKEN.test(m[1])) return unauthorized("The token is not valid.", origin);
  const hash = createHash("sha256").update(m[1], "utf8").digest("hex");
  const key = `mcp:${hash.slice(0, 24)}`;
  const limit = deps.limiter ?? limiter;
  if (!limit.take(key)) {
    const wait = Math.max(1, limit.retryAfter(key));
    return { status: 429, body: { error: "too_many_requests", error_description: `Too many requests. Retry in ${wait} seconds.` }, headers: { "Retry-After": String(wait) } };
  }
  const id = await deps.identity(hash);
  if (!id) return unauthorized("The token is not valid or was revoked.", origin);

  const read = await readBounded(request, BODY_MAX_BYTES);
  if (!read.ok) return { status: 413, body: rpcError(null, -32600, "The body is over 256 KB."), headers };
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(read.bytes));
  } catch {
    return { status: 400, body: rpcError(null, -32700, "The body is not valid JSON."), headers };
  }
  const bearer = `Bearer ${m[1]}`;
  if (Array.isArray(parsed)) {
    if (parsed.length === 0 || parsed.length > 20) return { status: 400, body: rpcError(null, -32600, "A batch holds 1 to 20 messages."), headers };
    const out: unknown[] = [];
    // In order, one at a time: a write earlier in a batch is done before a read later in it.
    for (const msg of parsed) {
      const a = await answer(request, bearer, id, msg as Rpc, deps, origin);
      if (a !== null) out.push(a);
    }
    return out.length === 0 ? { status: 202, body: null, headers } : { status: 200, body: out, headers };
  }
  const a = await answer(request, bearer, id, parsed as Rpc, deps, origin);
  return a === null ? { status: 202, body: null, headers } : { status: 200, body: a, headers };
}
