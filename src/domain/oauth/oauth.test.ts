import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizationServerMetadata, parseAuthorize, parseRegistration, pkceMatches, protectedResourceMetadata, redirectAllowed, redirectLabel, validRedirectUri, withParams } from "./oauth";

const CLIENT = "mcp_abcdefghijklmnopqrstuvwx";
const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

describe("redirect addresses", () => {
  it("allows https, localhost http and app schemes, and nothing a browser would run", () => {
    expect(["https://claude.ai/api/mcp/auth_callback", "http://localhost:3334/callback", "http://127.0.0.1/cb", "cursor://anysphere.cursor-mcp/oauth/callback"].map(validRedirectUri)).toEqual([true, true, true, true]);
    expect(["http://example.com/cb", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://a.example/cb#frag", "https://user:pw@a.example/cb", "", "not a url", 5].map(validRedirectUri)).toEqual(Array(9).fill(false));
  });

  it("matches exactly, except the port of an address on this computer", () => {
    const registered = ["https://claude.ai/api/mcp/auth_callback", "http://localhost/callback"];
    expect(redirectAllowed(registered, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectAllowed(registered, "http://localhost:51234/callback")).toBe(true);
    expect(redirectAllowed(registered, "http://localhost:51234/other")).toBe(false);
    expect(redirectAllowed(registered, "https://claude.ai/api/mcp/auth_callback/x")).toBe(false);
    expect(redirectAllowed(registered, "https://evil.example/api/mcp/auth_callback")).toBe(false);
    expect(redirectAllowed(registered, "http://127.0.0.1:51234/callback")).toBe(false);
  });

  it("says where the person goes next", () => {
    expect(redirectLabel("https://claude.ai/api/mcp/auth_callback")).toBe("claude.ai");
    expect(redirectLabel("http://localhost:1/cb")).toBe("an app on this computer");
    expect(redirectLabel("cursor://x/cb")).toBe("the cursor app on this computer");
  });
});

describe("registration", () => {
  it("takes a name and redirect addresses", () => {
    expect(parseRegistration({ client_name: " Claude\n ", redirect_uris: ["https://claude.ai/cb", "https://claude.ai/cb"], token_endpoint_auth_method: "none" })).toEqual({ ok: true, value: { name: "Claude", redirectUris: ["https://claude.ai/cb"] } });
    expect(parseRegistration({ redirect_uris: ["http://localhost/cb"] })).toMatchObject({ ok: true, value: { name: "AI assistant" } });
  });

  it("refuses bad addresses and client secrets", () => {
    expect(parseRegistration({ redirect_uris: [] })).toMatchObject({ ok: false, error: "invalid_redirect_uri" });
    expect(parseRegistration({ redirect_uris: ["http://example.com/cb"] })).toMatchObject({ ok: false, error: "invalid_redirect_uri" });
    expect(parseRegistration(null)).toMatchObject({ ok: false });
    expect(parseRegistration({ redirect_uris: ["https://a.example/cb"], token_endpoint_auth_method: "client_secret_post" })).toMatchObject({ ok: false, error: "invalid_client_metadata" });
  });
});

describe("authorization request", () => {
  const q = (o: Record<string, string>) => new URLSearchParams({ client_id: CLIENT, redirect_uri: "https://claude.ai/cb", response_type: "code", code_challenge: CHALLENGE, code_challenge_method: "S256", state: "s1", ...o });

  it("reads a complete request", () => {
    expect(parseAuthorize(q({}))).toEqual({ ok: true, value: { clientId: CLIENT, redirectUri: "https://claude.ai/cb", state: "s1", codeChallenge: CHALLENGE } });
  });

  it("shows the person an error when the client or the return address is not usable", () => {
    expect(parseAuthorize(q({ client_id: "x" }))).toMatchObject({ ok: false, where: "page" });
    expect(parseAuthorize(q({ redirect_uri: "javascript:alert(1)" }))).toMatchObject({ ok: false, where: "page" });
  });

  it("requires a code response and PKCE S256", () => {
    expect(parseAuthorize(q({ response_type: "token" }))).toMatchObject({ ok: false, where: "redirect", error: "unsupported_response_type" });
    expect(parseAuthorize(q({ code_challenge_method: "plain" }))).toMatchObject({ ok: false, where: "redirect", error: "invalid_request" });
    expect(parseAuthorize(q({ code_challenge: "short" }))).toMatchObject({ ok: false, where: "redirect", error: "invalid_request" });
  });
});

describe("PKCE and metadata", () => {
  it("accepts only the verifier of the challenge", () => {
    expect(pkceMatches(VERIFIER, CHALLENGE)).toBe(true);
    expect(pkceMatches("w".repeat(50), CHALLENGE)).toBe(false);
    expect(pkceMatches("short", CHALLENGE)).toBe(false);
    expect(pkceMatches(undefined, CHALLENGE)).toBe(false);
  });

  it("adds parameters to a redirect address", () => {
    expect(withParams("https://claude.ai/cb?x=1", { code: "c", state: null })).toBe("https://claude.ai/cb?x=1&code=c");
  });

  it("describes the server at its own origin", () => {
    const o = "https://t.example.com";
    expect(authorizationServerMetadata(o)).toMatchObject({ issuer: o, authorization_endpoint: `${o}/oauth/authorize`, token_endpoint: `${o}/api/oauth/token`, registration_endpoint: `${o}/api/oauth/register`, code_challenge_methods_supported: ["S256"], logo_uri: `${o}/brand/icon.png` });
    expect(protectedResourceMetadata(o)).toEqual({ resource: `${o}/api/mcp`, authorization_servers: [o], bearer_methods_supported: ["header"] });
  });
});
