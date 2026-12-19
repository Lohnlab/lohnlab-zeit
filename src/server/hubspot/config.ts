import "server-only";
import { trustedOrigin } from "@/server/email/origin";
import { appOrigin } from "@/server/calendar/config";
import { readTokenKey } from "@/server/calendar/crypto";

// HubSpot is on when HUBSPOT_OAUTH_CLIENT_ID, HUBSPOT_OAUTH_CLIENT_SECRET and CALENDAR_TOKEN_KEY
// are set. Without them the connectors page shows a setup sentence, like the calendars.

export const CALLBACK_PATH = "/api/hubspot/callback";

export const HUBSPOT_SCOPES = [
  "oauth",
  "crm.objects.companies.read",
  "crm.objects.contacts.read",
  "crm.objects.deals.read",
  "crm.schemas.deals.read",
  "crm.schemas.companies.read",
  "crm.schemas.contacts.read",
] as const;

export const HUBSPOT_API_URL = "https://api.hubapi.com";
export const HUBSPOT_AUTHORIZE_URL = "https://app.hubspot.com/oauth/authorize";

export type HubSpotOAuth = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

/** The API origin, without a trailing slash. */
export function hubspotApiBase(env: Record<string, string | undefined> = process.env): string {
  const custom = env.HUBSPOT_API_BASE_URL?.trim();
  if (!custom) return HUBSPOT_API_URL;
  if (env.NODE_ENV === "production" && env.HUBSPOT_API_ALLOW_CUSTOM !== "1") {
    throw new Error("HUBSPOT_API_BASE_URL is set in a production build without HUBSPOT_API_ALLOW_CUSTOM=1.");
  }
  const url = new URL(custom);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("HUBSPOT_API_BASE_URL must be an http or https URL.");
  }
  return url.toString().replace(/\/$/, "");
}

export function hubspotAuthorizeUrl(env: Record<string, string | undefined> = process.env): string {
  const custom = env.HUBSPOT_API_BASE_URL?.trim();
  if (!custom) return HUBSPOT_AUTHORIZE_URL;
  return `${hubspotApiBase(env)}/oauth/authorize`;
}

export function hubspotEnabled(): boolean {
  return Boolean(process.env.HUBSPOT_OAUTH_CLIENT_ID && process.env.HUBSPOT_OAUTH_CLIENT_SECRET && readTokenKey());
}

export function hubspotConfig(requestOrigin: string): { oauth: HubSpotOAuth; key: Buffer } | null {
  const clientId = process.env.HUBSPOT_OAUTH_CLIENT_ID;
  const clientSecret = process.env.HUBSPOT_OAUTH_CLIENT_SECRET;
  const key = readTokenKey();
  if (!clientId || !clientSecret || !key) return null;
  const origin = requestOrigin === "" ? (trustedOrigin(process.env) ?? "") : appOrigin(requestOrigin);
  if (origin === null) return null;
  return { oauth: { clientId, clientSecret, redirectUri: `${origin}${CALLBACK_PATH}` }, key };
}
