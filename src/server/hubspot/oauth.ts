import "server-only";
import { decryptToken, encryptToken, subKey } from "@/server/calendar/crypto";
import { cookieOptionsFor } from "@/server/calendar/oauth";
import { HUBSPOT_SCOPES, hubspotApiBase, hubspotAuthorizeUrl, type HubSpotOAuth } from "./config";

// HubSpot OAuth for a workspace. Authorize at app.hubspot.com, tokens at /oauth/2026-03/token
// (HubSpot docs, checked 2026-12-19). Access tokens last about 30 minutes. The callback cookie
// carries the state's nonce, bound to the member who started the flow.

export const OAUTH_COOKIE = "tt_hs_oauth";
export const OAUTH_COOKIE_PATH = "/api/hubspot";

export function cookieOptions(maxAge: number) {
  return cookieOptionsFor(OAUTH_COOKIE_PATH, maxAge);
}

export function sealCookie(value: { n: string; v: string }, key: Buffer, memberId: string): string {
  return encryptToken(JSON.stringify(value), subKey(key, "hubspot-cookie"), memberId);
}

export function openCookie(sealed: string | undefined, key: Buffer, memberId: string): { n: string; v: string } | null {
  if (!sealed) return null;
  try {
    const parsed = JSON.parse(decryptToken(sealed, subKey(key, "hubspot-cookie"), memberId)) as { n?: unknown; v?: unknown };
    return typeof parsed.n === "string" && typeof parsed.v === "string" ? { n: parsed.n, v: parsed.v } : null;
  } catch {
    return null;
  }
}

export const stateKey = (key: Buffer) => subKey(key, "hubspot-state");

export function authUrl(oauth: HubSpotOAuth, state: string): string {
  const url = new URL(hubspotAuthorizeUrl());
  url.searchParams.set("client_id", oauth.clientId);
  url.searchParams.set("redirect_uri", oauth.redirectUri);
  url.searchParams.set("scope", HUBSPOT_SCOPES.join(" "));
  url.searchParams.set("state", state);
  return url.toString();
}

export type TokenSet = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  hubId: string;
  scopes: string[];
};

type TokenBody = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  hub_id?: number | string;
  scopes?: string[];
  error?: string;
};

async function postForm(path: string, body: Record<string, string>): Promise<Response> {
  return fetch(`${hubspotApiBase()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
}

function readTokens(body: TokenBody, fallbackRefresh?: string): TokenSet {
  if (!body.access_token) throw new Error("HubSpot did not return an access token.");
  const refresh = body.refresh_token ?? fallbackRefresh;
  if (!refresh) throw new Error("HubSpot did not return a refresh token.");
  return {
    accessToken: body.access_token,
    refreshToken: refresh,
    expiresIn: Number(body.expires_in) > 0 ? Number(body.expires_in) : 1800,
    hubId: body.hub_id !== undefined ? String(body.hub_id) : "",
    scopes: Array.isArray(body.scopes) ? body.scopes.map(String) : [],
  };
}

export async function exchangeCode(oauth: HubSpotOAuth, code: string): Promise<TokenSet> {
  const res = await postForm("/oauth/2026-03/token", {
    grant_type: "authorization_code",
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    redirect_uri: oauth.redirectUri,
    code,
  });
  const body = (await res.json().catch(() => ({}))) as TokenBody;
  if (!res.ok) throw new Error(body.error ?? `HubSpot token exchange answered ${res.status}`);
  return readTokens(body);
}

export async function refreshAccess(oauth: HubSpotOAuth, refreshToken: string): Promise<TokenSet> {
  const res = await postForm("/oauth/2026-03/token", {
    grant_type: "refresh_token",
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    refresh_token: refreshToken,
  });
  const body = (await res.json().catch(() => ({}))) as TokenBody;
  if (!res.ok) throw new Error(body.error ?? `HubSpot token refresh answered ${res.status}`);
  return readTokens(body, refreshToken);
}

export type TokenInfo = {
  hubId: string;
  hubDomain: string | null;
  scopes: string[];
  user: string | null;
};

export async function introspect(oauth: HubSpotOAuth, token: string, hint: "access_token" | "refresh_token"): Promise<TokenInfo | null> {
  const res = await postForm("/oauth/2026-03/token/introspect", {
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    token_type_hint: hint,
    token,
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => ({}))) as {
    active?: boolean;
    hub_id?: number | string;
    hub_domain?: string;
    scopes?: string[];
    user?: string;
  };
  if (body.active === false) return null;
  return {
    hubId: body.hub_id !== undefined ? String(body.hub_id) : "",
    hubDomain: typeof body.hub_domain === "string" ? body.hub_domain : null,
    scopes: Array.isArray(body.scopes) ? body.scopes.map(String) : [],
    user: typeof body.user === "string" ? body.user : null,
  };
}

export async function revokeRefresh(oauth: HubSpotOAuth, refreshToken: string): Promise<void> {
  await postForm("/oauth/2026-03/token/revoke", {
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    token: refreshToken,
    token_type_hint: "refresh_token",
  }).catch(() => null);
}

export type AccountInfo = { portalId: string; name: string; uiDomain: string };

export async function accountInfo(accessToken: string): Promise<AccountInfo | null> {
  const res = await fetch(`${hubspotApiBase()}/account-info/v3/details`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => ({}))) as {
    portalId?: number | string;
    accountName?: string;
    uiDomain?: string;
  };
  const portalId = body.portalId !== undefined ? String(body.portalId) : "";
  if (!/^[0-9]{1,20}$/.test(portalId)) return null;
  const ui = (body.uiDomain ?? "app.hubspot.com").replace(/^https?:\/\//, "").replace(/\/$/, "");
  return {
    portalId,
    name: typeof body.accountName === "string" ? body.accountName.slice(0, 300) : "",
    uiDomain: /^[a-z0-9.-]{1,80}$/.test(ui) ? ui : "app.hubspot.com",
  };
}
