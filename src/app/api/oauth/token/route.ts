import { exchange } from "@/server/oauth/flow";
import { callerIp, oauthJson, oauthPreflight } from "@/server/oauth/http";
import { oauthService } from "@/server/oauth/service";
import { createRateLimiter } from "@/server/assistant/rate-limit";

// The token endpoint: an assistant exchanges the code from /oauth/authorize, with its PKCE
// verifier, for a workspace API token (src/server/oauth/flow.ts).
const limiter = createRateLimiter(30, 60_000);
const BODY_MAX = 16 * 1024;

export async function POST(request: Request) {
  if (!limiter.take(callerIp(request))) return oauthJson(429, { error: "too_many_requests", error_description: "Too many requests. Try again in a minute." });
  const text = await request.text();
  if (text.length > BODY_MAX) return oauthJson(400, { error: "invalid_request", error_description: "The request is too large." });
  const type = request.headers.get("content-type") ?? "";
  let form: URLSearchParams;
  if (type.includes("application/json")) {
    try {
      const o = JSON.parse(text) as Record<string, unknown>;
      form = new URLSearchParams(Object.entries(o).filter(([, v]) => typeof v === "string") as [string, string][]);
    } catch {
      return oauthJson(400, { error: "invalid_request", error_description: "The request could not be read." });
    }
  } else {
    form = new URLSearchParams(text);
  }
  try {
    const r = await exchange(form, oauthService);
    return oauthJson(r.status, r.body);
  } catch (error) {
    console.error("OAuth token exchange failed", error instanceof Error ? error.message : "unknown");
    return oauthJson(500, { error: "server_error", error_description: "The connection could not be finished. Try again." });
  }
}

export const OPTIONS = oauthPreflight;
