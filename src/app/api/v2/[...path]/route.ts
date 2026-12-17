import { serveHarvest } from "@/server/harvest-api/dispatch";

// The Harvest-compatible API (docs/api/README.md): Harvest API v2's paths, methods, parameters
// and objects under /api/v2. Authenticated by a workspace API token and the account id, not by a
// signed-in session; the access rule is in src/server/harvest-api/dispatch.ts.
// Chrome extensions (LohnLab Zeit) may call this API; chrome-extension:// origins get CORS headers.

export const maxDuration = 60;

const JSON_TYPE = "application/json; charset=utf-8";

const EXT_CORS_HEADERS = {
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Harvest-Account-Id, User-Agent, Accept",
  "Access-Control-Max-Age": "86400",
} as const;

/** Allow the LohnLab Zeit Chrome extension (and only extension origins) to call /api/v2. */
function extensionCors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (!origin || !origin.startsWith("chrome-extension://")) return {};
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin", ...EXT_CORS_HEADERS };
}

async function handle(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const cors = extensionCors(request);
  try {
    const r = await serveHarvest(request);
    // X-Request-Id names the request in the server log, as Harvest's (Rails) responses do.
    const headers: Record<string, string> = { "Cache-Control": "no-store", "X-Request-Id": requestId, ...cors, ...r.headers };
    if (r.body === null || r.body === undefined) return new Response(null, { status: r.status, headers });
    // A string body (Harvest's HTML 404 and 400 pages, its plain-text "No such account.") goes out
    // as is with the content type its reply names; everything else is JSON, typed as Harvest types it.
    if (typeof r.body === "string") return new Response(r.body, { status: r.status, headers });
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": JSON_TYPE, ...headers } });
  } catch (error) {
    console.error("Harvest API failed", requestId, error instanceof Error ? error.message : "unknown");
    return new Response(JSON.stringify({ status: 500, error: "Internal Server Error", message: "The request could not be handled. Try again." }), {
      status: 500,
      headers: { "Cache-Control": "no-store", "Content-Type": JSON_TYPE, "X-Request-Id": requestId, ...cors },
    });
  }
}

export async function OPTIONS(request: Request): Promise<Response> {
  const cors = extensionCors(request);
  if (!cors["Access-Control-Allow-Origin"]) {
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 204, headers: cors });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
export const PUT = handle;
