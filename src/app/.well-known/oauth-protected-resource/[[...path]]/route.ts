import { protectedResourceMetadata } from "@/domain/oauth/oauth";
import { oauthJson, oauthOrigin, oauthPreflight } from "@/server/oauth/http";

// OAuth protected resource metadata (RFC 9728): tells an assistant that got a 401 from /api/mcp
// where to sign the person in. Answers at this path and with the resource path added.
export function GET(request: Request) {
  return oauthJson(200, protectedResourceMetadata(oauthOrigin(request)), "public, max-age=3600");
}

export const OPTIONS = oauthPreflight;
