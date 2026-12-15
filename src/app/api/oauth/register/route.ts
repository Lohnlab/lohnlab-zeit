import { register } from "@/server/oauth/flow";
import { callerIp, oauthJson, oauthPreflight } from "@/server/oauth/http";
import { oauthService } from "@/server/oauth/service";
import { createRateLimiter } from "@/server/assistant/rate-limit";

// Dynamic client registration (RFC 7591): an assistant registers itself before it sends a
// person to /oauth/authorize. Open to anyone, so it is rate limited per address and a
// registration grants nothing: access comes only from a signed-in person's approval.
const limiter = createRateLimiter(20, 60 * 60_000);
const BODY_MAX = 16 * 1024;

export async function POST(request: Request) {
  if (!limiter.take(callerIp(request))) return oauthJson(429, { error: "too_many_requests", error_description: "Too many registrations from this address. Try again in an hour." });
  const text = await request.text();
  if (text.length > BODY_MAX) return oauthJson(400, { error: "invalid_client_metadata", error_description: "The registration is too large." });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return oauthJson(400, { error: "invalid_client_metadata", error_description: "The registration must be JSON." });
  }
  const r = await register(body, oauthService);
  return oauthJson(r.status, r.body);
}

export const OPTIONS = oauthPreflight;
