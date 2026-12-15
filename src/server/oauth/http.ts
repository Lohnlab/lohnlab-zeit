import { appOrigin } from "@/brand/legal";

/** The origin the OAuth documents name: the app's public one, or the request's own in development. */
export function oauthOrigin(request: Request): string {
  return appOrigin() ?? new URL(request.url).origin;
}

// Assistants that run in a browser read these endpoints across origins. They carry no cookie
// and answer the same to anyone, so any origin may read them.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

export function oauthJson(status: number, body: unknown, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, ...CORS } });
}

export function oauthPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

/** The caller's address for the rate limits, as the platform's proxy reports it. */
export function callerIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
