import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../assistant/rate-limit";
import type { Identity, Reply } from "../harvest-api/admit";
import { serveMcp, type McpDeps } from "./serve";

// The MCP server: the token, the protocol messages, the tools a token is shown, and a tool call
// run as an /api/v2 request.

const TOKEN = "tt_" + "b".repeat(43);
const HASH = createHash("sha256").update(TOKEN).digest("hex");

function identity(over: Partial<Identity> = {}): Identity {
  return { token_id: "t1", workspace_id: "w1", slug: "example", account_id: 100001, scopes: ["reports:read", "time:write"], member_id: "m1", user_id: "u1", role: "member", read_only: false, query_tokens: false, ...over };
}

function deps(over: Partial<Identity> = {}, respond: (r: Request) => Reply | Promise<Reply> = () => ({ status: 200, body: { ok: true }, headers: {} })) {
  const calls: Request[] = [];
  const d: McpDeps = {
    identity: async (hash) => (hash === HASH ? identity(over) : null),
    call: async (r) => {
      calls.push(r);
      return respond(r);
    },
    limiter: createRateLimiter(100, 15_000),
    serverName: "Example tracker",
  };
  return { d, calls };
}

function post(body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` }): Request {
  return new Request("https://tracker.example.com/api/mcp", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "client/1.0", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
}

const rpc = (method: string, params?: unknown, id: number | undefined = 1) => ({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), method, ...(params === undefined ? {} : { params }) });
type Body = { result?: Record<string, unknown>; error?: { code: number; message: string } };

describe("serveMcp", () => {
  it("refuses a request without a valid token with 401 and names the scheme", async () => {
    const { d, calls } = deps();
    for (const headers of [{} as Record<string, string>, { Authorization: "Basic abc" }, { Authorization: "Bearer nope" }, { Authorization: `Bearer tt_${"c".repeat(43)}` }]) {
      const r = await serveMcp(post(rpc("tools/list"), headers), d);
      expect(r.status).toBe(401);
      expect(r.headers["WWW-Authenticate"]).toContain("Bearer");
      expect(r.headers["WWW-Authenticate"]).toContain('resource_metadata="');
      expect(r.headers["WWW-Authenticate"]).toContain("/.well-known/oauth-protected-resource");
    }
    expect(calls.length).toBe(0);
  });

  it("answers GET with 405", async () => {
    const r = await serveMcp(new Request("https://tracker.example.com/api/mcp", { headers: { Authorization: `Bearer ${TOKEN}` } }), deps().d);
    expect(r.status).toBe(405);
  });

  it("initializes with the client's protocol version when it knows it, and the newest otherwise", async () => {
    const { d } = deps();
    const known = (await serveMcp(post(rpc("initialize", { protocolVersion: "2025-03-26" })), d)).body as Body;
    expect(known.result?.protocolVersion).toBe("2025-03-26");
    expect((known.result?.serverInfo as { title: string }).title).toBe("Example tracker");
    expect((known.result?.serverInfo as { icons: { src: string }[] }).icons[0].src).toBe("https://tracker.example.com/brand/icon.png");
    expect(String(known.result?.instructions)).toContain("example");
    const other = (await serveMcp(post(rpc("initialize", { protocolVersion: "1999-01-01" })), d)).body as Body;
    expect(other.result?.protocolVersion).toBe("2025-06-18");
  });

  it("answers a notification with 202 and no body, and ping with an empty result", async () => {
    const { d } = deps();
    const n = await serveMcp(post(rpc("notifications/initialized", undefined, undefined)), d);
    expect([n.status, n.body]).toEqual([202, null]);
    expect(((await serveMcp(post(rpc("ping")), d)).body as Body).result).toEqual({});
  });

  it("lists only the tools the token's scopes allow", async () => {
    const names = async (scopes: string[]) => {
      const r = (await serveMcp(post(rpc("tools/list")), deps({ scopes }).d)).body as Body;
      return (r.result?.tools as { name: string }[]).map((t) => t.name);
    };
    const read = await names(["reports:read"]);
    expect(read).toContain("list_time_entries");
    expect(read).toContain("list_retainer_terms");
    expect(read).toContain("report_retainers");
    expect(read).not.toContain("create_time_entry");
    expect(read).not.toContain("create_retainer_project");
    expect(await names(["reports:read", "time:write"])).toContain("create_time_entry");
    expect(await names(["reports:read", "projects:write"])).toContain("close_month");
  });

  it("runs an app tool through deps.runApp", async () => {
    const calls: { name: string; args: unknown }[] = [];
    const { d } = deps({ scopes: ["reports:read", "projects:write"] });
    d.runApp = async (_id, name, args) => {
      calls.push({ name, args });
      return { ok: true, text: JSON.stringify({ id: "p1" }) };
    };
    const r = (await serveMcp(
      post(rpc("tools/call", { name: "create_retainer_project", arguments: { client_id: "c1", name: "Retainer", start_month: "2026-01", monthly_hours: "40" } })),
      d,
    )).body as Body;
    expect(r.result).toEqual({ content: [{ type: "text", text: '{"id":"p1"}' }] });
    expect(calls).toEqual([
      { name: "create_retainer_project", args: { client_id: "c1", name: "Retainer", start_month: "2026-01", monthly_hours: "40" } },
    ]);
  });

  it("returns an app tool refusal as a tool error", async () => {
    const { d } = deps({ scopes: ["reports:read", "projects:write"] });
    d.runApp = async () => ({ ok: false, error: "This month is closed." });
    const r = (await serveMcp(post(rpc("tools/call", { name: "close_month", arguments: { month: "2026-11" } })), d)).body as Body;
    expect(r.result).toEqual({ content: [{ type: "text", text: "This month is closed." }], isError: true });
  });

  it("refuses an app tool when the token lacks its scope", async () => {
    let ran = false;
    const { d } = deps({ scopes: ["reports:read"] });
    d.runApp = async () => {
      ran = true;
      return { ok: true, text: "{}" };
    };
    const r = (await serveMcp(post(rpc("tools/call", { name: "close_month", arguments: { month: "2026-11" } })), d)).body as Body;
    expect(r.result?.isError).toBe(true);
    expect(JSON.stringify(r.result)).toContain("projects:write");
    expect(ran).toBe(false);
  });

  it("runs a tool as an /api/v2 request with the token, the account id and the arguments", async () => {
    const { d, calls } = deps({}, () => ({ status: 201, body: { id: 5, hours: 1.5 }, headers: {} }));
    const r = (await serveMcp(post(rpc("tools/call", { name: "create_time_entry", arguments: { project_id: 3, task_id: 4, spent_date: "2026-12-01", hours: 1.5 } })), d)).body as Body;
    expect(r.result).toEqual({ content: [{ type: "text", text: '{"id":5,"hours":1.5}' }] });
    expect(calls.length).toBe(1);
    const sent = calls[0];
    expect(sent.method).toBe("POST");
    expect(sent.url).toBe("https://tracker.example.com/api/v2/time_entries");
    expect(sent.headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(sent.headers.get("harvest-account-id")).toBe("100001");
    expect(sent.headers.get("user-agent")).toBe("MCP (client/1.0)");
    expect(await sent.json()).toEqual({ project_id: 3, task_id: 4, spent_date: "2026-12-01", hours: 1.5 });
  });

  it("sends a read's filters in the query string", async () => {
    const { d, calls } = deps();
    await serveMcp(post(rpc("tools/call", { name: "list_time_entries", arguments: { client_id: 12, from: "2026-11-01", to: "2026-11-30" } })), d);
    expect(calls[0].url).toBe("https://tracker.example.com/api/v2/time_entries?client_id=12&from=2026-11-01&to=2026-11-30&per_page=100");
    expect(calls[0].method).toBe("GET");
  });

  it("returns an endpoint's refusal as a tool error with its message", async () => {
    const { d } = deps({}, () => ({ status: 422, body: { message: "Notes can't be blank" }, headers: {} }));
    const r = (await serveMcp(post(rpc("tools/call", { name: "create_time_entry", arguments: { project_id: 3, task_id: 4, spent_date: "2026-12-01", hours: 1 } })), d)).body as Body;
    expect(r.result).toEqual({ content: [{ type: "text", text: "Notes can't be blank" }], isError: true });
  });

  it("does not run a tool the token has no scope for, a tool with bad arguments, or an unknown tool", async () => {
    const { d, calls } = deps({ scopes: ["reports:read"] });
    const noScope = (await serveMcp(post(rpc("tools/call", { name: "create_time_entry", arguments: { project_id: 3, task_id: 4, spent_date: "2026-12-01" } })), d)).body as Body;
    expect(noScope.result?.isError).toBe(true);
    expect(JSON.stringify(noScope.result)).toContain("time:write");
    const bad = (await serveMcp(post(rpc("tools/call", { name: "get_time_entry", arguments: {} })), d)).body as Body;
    expect(bad.result?.isError).toBe(true);
    const unknown = (await serveMcp(post(rpc("tools/call", { name: "drop_everything" })), d)).body as Body;
    expect(unknown.error?.code).toBe(-32602);
    expect(calls.length).toBe(0);
  });

  it("answers bad JSON, a bad message and an unknown method with JSON-RPC errors", async () => {
    const { d } = deps();
    const parse = await serveMcp(post("{not json"), d);
    expect([parse.status, (parse.body as Body).error?.code]).toEqual([400, -32700]);
    expect(((await serveMcp(post({ id: 1, method: "tools/list" }), d)).body as Body).error?.code).toBe(-32600);
    expect(((await serveMcp(post(rpc("resources/list")), d)).body as Body).error?.code).toBe(-32601);
  });

  it("answers a batch in order and limits requests per token", async () => {
    const { d } = deps();
    const batch = (await serveMcp(post([rpc("ping", undefined, 1), rpc("notifications/initialized", undefined, undefined), rpc("ping", undefined, 2)]), d)).body as { id: number }[];
    expect(batch.map((b) => b.id)).toEqual([1, 2]);
    const limited = { ...deps().d, limiter: createRateLimiter(1, 15_000) };
    expect((await serveMcp(post(rpc("ping")), limited)).status).toBe(200);
    const second = await serveMcp(post(rpc("ping")), limited);
    expect(second.status).toBe(429);
    expect(Number(second.headers["Retry-After"])).toBeGreaterThan(0);
  });
});
