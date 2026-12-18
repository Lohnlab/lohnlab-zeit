import type { CachedEvent, ResponseStatus } from "@/domain/gcal/events";
import { linkHosts, meetingKind } from "@/domain/gcal/meeting";
import { TITLE_MAX } from "@/domain/gcal/events";
import type { Fetch } from "./google";
import type { OAuthConfig, TokenSet } from "./google";
import { STALE_MS, type Connection, type SyncStore } from "./sync";

// Read-only Outlook via Microsoft Graph. The Entra app asks only for Calendars.Read.
// Events land in the same cache as Google events. The calendar id is the Graph calendar id,
// so the two providers do not share a row.

export const SCOPE_CALENDARS = "https://graph.microsoft.com/Calendars.Read";
const SCOPES = ["openid", "profile", "email", "offline_access", SCOPE_CALENDARS];

export class MicrosoftError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Microsoft ${status} ${code}`);
  }
}

function authority(tenant: string): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0`;
}

export function outlookAuthUrl(
  cfg: OAuthConfig,
  tenant: string,
  opts: { state: string; challenge: string; consent: boolean },
): string {
  const url = new URL(`${authority(tenant)}/authorize`);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  // form_post keeps the long Microsoft code out of the address, so the browser still sends the session cookie.
  url.searchParams.set("response_mode", "form_post");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("state", opts.state);
  url.searchParams.set("code_challenge", opts.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  // Entra erlaubt nur einen prompt-Wert. select_account öffnet die Kontoliste.
  // Zwei Werte wie "select_account consent" lehnt Microsoft mit AADSTS90023 ab.
  // Die Zustimmung erscheint von selbst, wenn das Konto den Kalenderzugriff noch nicht hat.
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

async function tokenRequest(f: Fetch, tenant: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await f(`${authority(tenant)}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new MicrosoftError(res.status, typeof json.error === "string" ? json.error : "token_error");
  return json;
}

function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  const part = idToken.split(".")[1];
  if (!part) return null;
  try {
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { email?: unknown; preferred_username?: unknown };
    const email = typeof payload.email === "string" ? payload.email : payload.preferred_username;
    return typeof email === "string" && email.includes("@") ? email.slice(0, 320) : null;
  } catch {
    return null;
  }
}

function readTokens(json: Record<string, unknown>, now: number): TokenSet {
  if (typeof json.access_token !== "string") throw new MicrosoftError(200, "no_access_token");
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : 3600;
  const scope = typeof json.scope === "string" ? json.scope.split(" ").filter(Boolean) : [];
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : null,
    expiresAt: new Date(now + expiresIn * 1000).toISOString(),
    scopes: scope,
    email: emailFromIdToken(json.id_token),
  };
}

export function hasCalendarScope(scopes: string[]): boolean {
  return scopes.some((s) => s === SCOPE_CALENDARS || s === "Calendars.Read");
}

export async function exchangeOutlookCode(f: Fetch, cfg: OAuthConfig, tenant: string, code: string, verifier: string, now = Date.now()): Promise<TokenSet> {
  const json = await tokenRequest(f, tenant, {
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: cfg.redirectUri,
    code_verifier: verifier,
    scope: SCOPES.join(" "),
  });
  return readTokens(json, now);
}

export async function refreshOutlookAccess(
  f: Fetch,
  cfg: OAuthConfig,
  tenant: string,
  refreshToken: string,
  now = Date.now(),
): Promise<{ ok: true; accessToken: string; expiresAt: string; scopes: string[] } | { ok: false; revoked: boolean }> {
  try {
    const json = await tokenRequest(f, tenant, {
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      scope: SCOPES.join(" "),
    });
    const tokens = readTokens(json, now);
    return { ok: true, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt, scopes: tokens.scopes };
  } catch (error) {
    return { ok: false, revoked: error instanceof MicrosoftError && (error.code === "invalid_grant" || error.code === "interaction_required") };
  }
}

type GraphEvent = {
  id?: string;
  subject?: string;
  isAllDay?: boolean;
  isCancelled?: boolean;
  showAs?: string;
  start?: { dateTime?: string; timeZone?: string };
  end?: { dateTime?: string; timeZone?: string };
  responseStatus?: { response?: string };
  attendees?: { emailAddress?: { address?: string }; type?: string }[];
  organizer?: { emailAddress?: { address?: string } };
  seriesMasterId?: string;
  iCalUId?: string;
  lastModifiedDateTime?: string;
  isOnlineMeeting?: boolean;
  onlineMeetingProvider?: string;
  onlineMeeting?: { joinUrl?: string };
  location?: { displayName?: string };
};

function graphInstant(dateTime: string | undefined, allDay: boolean): string | null {
  if (!dateTime) return null;
  if (allDay) {
    const day = dateTime.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    return new Date(`${day}T00:00:00Z`).toISOString();
  }
  const trimmed = dateTime.replace(/\.\d+$/, "");
  const withZone = /[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed) ? trimmed : `${trimmed}Z`;
  const t = Date.parse(withZone);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function cut(text: unknown, max: number): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim();
  return t === "" ? null : t.slice(0, max);
}

/** One Graph calendarView item, or null when the app should not suggest it. */
export function parseOutlookEvent(raw: GraphEvent, calendarId: string): CachedEvent | null {
  if (!raw || typeof raw.id !== "string" || raw.id === "") return null;
  if (raw.isCancelled) return null;
  if (raw.showAs === "oof") return null;
  const response = raw.responseStatus?.response;
  if (response === "declined") return null;
  let responseStatus: ResponseStatus = "accepted";
  if (response === "tentativelyAccepted") responseStatus = "tentative";
  else if (response === "notResponded" || response === "none") responseStatus = "needsAction";

  const allDay = raw.isAllDay === true;
  const startsAt = graphInstant(raw.start?.dateTime, allDay);
  const endsAt = graphInstant(raw.end?.dateTime, allDay);
  if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) return null;

  const attendees = Array.isArray(raw.attendees) ? raw.attendees : [];
  const people = attendees.filter((a) => a?.type !== "resource" && typeof a?.emailAddress?.address === "string");
  const domains = new Set<string>();
  for (const a of people) {
    const email = a.emailAddress!.address!;
    const at = email.lastIndexOf("@");
    if (at > 0) domains.add(email.slice(at + 1).trim().toLowerCase());
  }

  return {
    googleEventId: raw.id.slice(0, 1024),
    calendarId,
    icalUid: cut(raw.iCalUId, 1024),
    recurringEventId: cut(raw.seriesMasterId, 1024),
    title: cut(raw.subject, TITLE_MAX) ?? "(No title)",
    startsAt,
    endsAt,
    allDay,
    free: raw.showAs === "free",
    attendeeCount: people.length,
    attendeeDomains: [...domains].slice(0, 50),
    organizerEmail: cut(raw.organizer?.emailAddress?.address, 320),
    responseStatus,
    updatedAt: typeof raw.lastModifiedDateTime === "string" && Number.isFinite(Date.parse(raw.lastModifiedDateTime)) ? new Date(raw.lastModifiedDateTime).toISOString() : null,
    meeting: meetingKind({
      provider: raw.onlineMeetingProvider,
      location: raw.location?.displayName,
      hosts: [...linkHosts(raw.location?.displayName), ...linkHosts(raw.onlineMeeting?.joinUrl)],
    }),
  };
}

async function graphGet(f: Fetch, accessToken: string, url: string): Promise<Record<string, unknown>> {
  const res = await f(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      prefer: 'outlook.timezone="UTC"',
    },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = json.error as { code?: string } | undefined;
    throw new MicrosoftError(res.status, err?.code ?? "api_error");
  }
  return json;
}

/** The person's default calendar id, stored as the only Outlook calendar we read. */
export async function defaultCalendarId(f: Fetch, accessToken: string): Promise<string | null> {
  try {
    const json = await graphGet(f, accessToken, "https://graph.microsoft.com/v1.0/me/calendar?$select=id");
    return typeof json.id === "string" && json.id.length > 0 && json.id.length <= 1024 ? json.id : null;
  } catch {
    return null;
  }
}

const MAX_PAGES = 10;

export async function listOutlookEvents(f: Fetch, accessToken: string, calendarId: string, timeMin: string, timeMax: string): Promise<CachedEvent[]> {
  const out: CachedEvent[] = [];
  const first = new URL(`https://graph.microsoft.com/v1.0/me/calendars/${encodeURIComponent(calendarId)}/calendarView`);
  first.searchParams.set("startDateTime", timeMin);
  first.searchParams.set("endDateTime", timeMax);
  first.searchParams.set("$top", "100");
  first.searchParams.set("$select", "id,subject,start,end,isAllDay,isCancelled,showAs,responseStatus,attendees,organizer,seriesMasterId,iCalUId,lastModifiedDateTime,isOnlineMeeting,onlineMeetingProvider,onlineMeeting,location");
  let url: string | undefined = first.toString();
  for (let page = 0; page < MAX_PAGES && url; page++) {
    const json = await graphGet(f, accessToken, url);
    for (const item of (json.value as GraphEvent[] | undefined) ?? []) {
      const parsed = parseOutlookEvent(item, calendarId);
      if (parsed) out.push(parsed);
    }
    url = typeof json["@odata.nextLink"] === "string" ? json["@odata.nextLink"] : undefined;
  }
  return out;
}

async function accessToken(f: Fetch, cfg: OAuthConfig, tenant: string, conn: Connection, store: SyncStore, now: number): Promise<{ ok: true; token: string } | { ok: false; status: "reconnect" }> {
  const fresh = conn.accessToken && conn.accessExpiresAt && Date.parse(conn.accessExpiresAt) > now + 60_000;
  if (fresh && conn.accessToken) return { ok: true, token: conn.accessToken };
  const next = await refreshOutlookAccess(f, cfg, tenant, conn.refreshToken, now);
  if (!next.ok) {
    if (next.revoked) await store.markReconnect();
    return { ok: false, status: "reconnect" };
  }
  await store.saveAccess(next.accessToken, next.expiresAt);
  return { ok: true, token: next.accessToken };
}

/**
 * Reads the default Outlook calendar for the range and replaces that window in the cache.
 * A fresh window is skipped unless force is set. Microsoft has no per-token revoke the app can call.
 */
export async function syncOutlookRange(opts: {
  fetch: Fetch;
  cfg: OAuthConfig;
  tenant: string;
  conn: Connection;
  store: SyncStore;
  timeMin: string;
  timeMax: string;
  windowKey: string;
  force: boolean;
  now?: number;
}): Promise<{ status: "synced" | "fresh" | "reconnect"; fetched: number }> {
  const now = opts.now ?? Date.now();
  if (opts.conn.needsReconnect || !opts.conn.refreshToken) return { status: "reconnect", fetched: 0 };
  const calendarId = opts.conn.calendarIds[0];
  if (!calendarId) return { status: "synced", fetched: 0 };
  const previous = opts.conn.syncState[calendarId]?.[opts.windowKey];
  if (!opts.force && previous && now - Date.parse(previous) < STALE_MS) {
    return { status: "fresh", fetched: 0 };
  }
  const auth = await accessToken(opts.fetch, opts.cfg, opts.tenant, opts.conn, opts.store, now);
  if (!auth.ok) return { status: "reconnect", fetched: 0 };
  try {
    const events = await listOutlookEvents(opts.fetch, auth.token, calendarId, opts.timeMin, opts.timeMax);
    await opts.store.replaceWindow(calendarId, opts.timeMin, opts.timeMax, events);
    const fetchedAt = new Date(now).toISOString();
    const state = { ...opts.conn.syncState, [calendarId]: { ...(opts.conn.syncState[calendarId] ?? {}), [opts.windowKey]: fetchedAt } };
    await opts.store.saveSyncState(state, null, fetchedAt);
    return { status: "synced", fetched: events.length };
  } catch (error) {
    if (error instanceof MicrosoftError && error.status === 401) {
      await opts.store.markReconnect();
      return { status: "reconnect", fetched: 0 };
    }
    const message = error instanceof Error ? error.message : "Outlook did not return the calendar.";
    await opts.store.saveSyncState(opts.conn.syncState, message.slice(0, 500), new Date(now).toISOString());
    throw error;
  }
}
