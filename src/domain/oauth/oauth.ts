import { createHash } from "node:crypto";

// OAuth 2.1 for the MCP server (docs/setup/MCP.md), the parts with no I/O: the discovery
// documents, the checks on a registration and on an authorization request, and PKCE.

export const AUTHORIZE_PATH = "/oauth/authorize";
export const TOKEN_PATH = "/api/oauth/token";
export const REGISTER_PATH = "/api/oauth/register";
export const MCP_PATH = "/api/mcp";
export const RESOURCE_METADATA_PATH = "/.well-known/oauth-protected-resource";
export const CODE_TTL_SECONDS = 300;

/** Absolute URL of the product mark, for clients that read a logo from OAuth or MCP metadata. */
export function brandLogoUri(origin: string, markUrl = "/brand/icon.png"): string {
  return new URL(markUrl, origin.endsWith("/") ? origin : `${origin}/`).href;
}

export function authorizationServerMetadata(origin: string, markUrl = "/brand/icon.png") {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${TOKEN_PATH}`,
    registration_endpoint: `${origin}${REGISTER_PATH}`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    logo_uri: brandLogoUri(origin, markUrl),
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
  };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const REFUSED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:", "ws:", "wss:", "ftp:"]);

/**
 * A redirect address an assistant may register: https, http on this computer (localhost), or an
 * app's own scheme such as cursor://. No fragment, and nothing a browser would run or open as a file.
 */
export function validRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return LOOPBACK.has(url.hostname);
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && !REFUSED_SCHEMES.has(url.protocol);
}

/**
 * Whether the redirect address of a request is one the client registered. The match is exact,
 * except that an address on this computer may use any port (RFC 8252, section 7.3).
 */
export function redirectAllowed(registered: string[], requested: string): boolean {
  if (!validRedirectUri(requested)) return false;
  if (registered.includes(requested)) return true;
  const want = new URL(requested);
  if (want.protocol !== "http:" || !LOOPBACK.has(want.hostname)) return false;
  return registered.some((r) => {
    const have = new URL(r);
    return have.protocol === "http:" && have.hostname === want.hostname && have.pathname === want.pathname && have.search === want.search;
  });
}

/** Where the person is sent after they approve, as they would read it: a host, "this computer" or an app. */
export function redirectLabel(uri: string): string {
  const url = new URL(uri);
  if (url.protocol === "https:") return url.host;
  if (url.protocol === "http:") return "an app on this computer";
  return `the ${url.protocol.slice(0, -1)} app on this computer`;
}

export type Registration = { name: string; redirectUris: string[] };

/** The registration an assistant sent (RFC 7591), checked; or the error to answer with. */
export function parseRegistration(body: unknown): { ok: true; value: Registration } | { ok: false; error: string; description: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(validRedirectUri)) {
    return { ok: false, error: "invalid_redirect_uri", description: "redirect_uris must be 1 to 10 https, localhost or app-scheme addresses." };
  }
  const method = b.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") {
    return { ok: false, error: "invalid_client_metadata", description: "Only token_endpoint_auth_method none is supported; use PKCE." };
  }
  const raw = typeof b.client_name === "string" ? b.client_name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  return { ok: true, value: { name: (raw || "AI assistant").slice(0, 80), redirectUris: [...new Set(uris as string[])] } };
}

export type AuthorizeParams = { clientId: string; redirectUri: string; state: string | null; codeChallenge: string };

/**
 * The parameters of an authorization request. "page" errors name no usable client or return
 * address. "redirect" errors are ones OAuth lets a server send back to the client; the approval
 * page shows them to the person as well and redirects nobody, because any website can register
 * as a client.
 */
export function parseAuthorize(q: URLSearchParams):
  | { ok: true; value: AuthorizeParams }
  | { ok: false; where: "page"; message: string }
  | { ok: false; where: "redirect"; error: string; description: string; redirectUri: string; state: string | null; clientId: string } {
  const clientId = q.get("client_id") ?? "";
  const redirectUri = q.get("redirect_uri") ?? "";
  if (!/^mcp_[A-Za-z0-9_-]{20,60}$/.test(clientId)) return { ok: false, where: "page", message: "This connection request names no assistant. Start again from your assistant." };
  if (!validRedirectUri(redirectUri)) return { ok: false, where: "page", message: "This connection request has no valid return address. Start again from your assistant." };
  const state = q.get("state");
  const back = (error: string, description: string) => ({ ok: false as const, where: "redirect" as const, error, description, redirectUri, state, clientId });
  if (q.get("response_type") !== "code") return back("unsupported_response_type", "response_type must be code.");
  const challenge = q.get("code_challenge") ?? "";
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge) || q.get("code_challenge_method") !== "S256") {
    return back("invalid_request", "PKCE is required: send code_challenge with code_challenge_method S256.");
  }
  return { ok: true, value: { clientId, redirectUri, state, codeChallenge: challenge } };
}

/** The redirect address with the given parameters added. */
export function withParams(redirectUri: string, params: Record<string, string | null>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v !== null) url.searchParams.set(k, v);
  return url.toString();
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** PKCE S256: the verifier's SHA-256, base64url, must equal the challenge sent at the start. */
export function pkceMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return createHash("sha256").update(verifier, "ascii").digest("base64url") === challenge;
}

/** The name of the API token a connection made by sign-in gets; it shows in Connections. */
export function oauthConnectionName(clientName: string): string {
  return `${clientName.slice(0, 80)} Verbindung`;
}
