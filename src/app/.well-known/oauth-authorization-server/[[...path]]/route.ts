import { brand } from "@/brand/config";
import { authorizationServerMetadata } from "@/domain/oauth/oauth";
import { oauthJson, oauthOrigin, oauthPreflight } from "@/server/oauth/http";

// OAuth authorization server metadata (RFC 8414) for assistants that connect to /api/mcp. Some
// assistants ask for it with the resource path added, so every path under this one answers.
export function GET(request: Request) {
  return oauthJson(200, authorizationServerMetadata(oauthOrigin(request), brand.markUrl), "public, max-age=3600");
}

export const OPTIONS = oauthPreflight;
