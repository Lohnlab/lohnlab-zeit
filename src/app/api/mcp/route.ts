import { brand } from "@/brand/config";
import { appOrigin } from "@/brand/legal";
import { serveHarvest, serviceDeps } from "@/server/harvest-api/dispatch";
import { runAppTool } from "@/server/mcp/app-call";
import { serveMcp, type McpDeps } from "@/server/mcp/serve";

// The MCP server (docs/setup/MCP.md): the tools of the Harvest-compatible API for AI assistants,
// plus app tools for retainers, contracts, months, billing and structure, authenticated by a
// workspace API token. The flow is in src/server/mcp/serve.ts.

export const maxDuration = 60;

const JSON_TYPE = "application/json; charset=utf-8";

const deps: McpDeps = {
  identity: (hash) => serviceDeps.identity(hash),
  call: (request) => serveHarvest(request),
  runApp: (id, name, args) => runAppTool(id, name, args),
  serverName: brand.name,
  serverIconUrl: brand.markUrl,
  origin: appOrigin() ?? undefined,
};

async function handle(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  try {
    const r = await serveMcp(request, deps);
    const headers: Record<string, string> = { "Cache-Control": "no-store", "X-Request-Id": requestId, ...r.headers };
    if (r.body === null) return new Response(null, { status: r.status, headers });
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": JSON_TYPE, ...headers } });
  } catch (error) {
    console.error("MCP request failed", requestId, error instanceof Error ? error.message : "unknown");
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "The request could not be handled. Try again." } }), {
      status: 500,
      headers: { "Cache-Control": "no-store", "Content-Type": JSON_TYPE, "X-Request-Id": requestId },
    });
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
