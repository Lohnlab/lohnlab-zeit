import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** How long a Mac connect ticket stays valid. */
export const DESKTOP_TICKET_TTL_MS = 3 * 60 * 1000;

export type DesktopTicketPayload = {
  token: string;
  accountId: string;
  slug: string;
  appUrl: string;
};

type SignedTicket = DesktopTicketPayload & { exp: number };

function key(secret: string | undefined = process.env.SUPABASE_SERVICE_ROLE_KEY): Buffer | null {
  if (!secret) return null;
  return createHmac("sha256", secret).update("desktop-connect-ticket-v1").digest();
}

function sign(k: Buffer, value: string): string {
  return createHmac("sha256", k).update(value).digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function encode(payload: SignedTicket): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

/** Signed, short-lived ticket so the Mac app can redeem a connect result without putting the API token in the URL. */
export function mintDesktopTicket(
  payload: DesktopTicketPayload,
  now = Date.now(),
  secret?: string,
): string | null {
  const k = key(secret);
  if (!k) return null;
  if (!payload.token || !payload.accountId || !payload.slug || !payload.appUrl) return null;
  const body = encode({ ...payload, exp: now + DESKTOP_TICKET_TTL_MS });
  return `${body}.${sign(k, body)}`;
}

/** Returns the connect payload when the ticket is intact and still valid. */
export function readDesktopTicket(ticket: string | null | undefined, now = Date.now(), secret?: string): DesktopTicketPayload | null {
  const k = key(secret);
  if (!k || typeof ticket !== "string" || ticket.length === 0 || ticket.length > 4096) return null;
  const dot = ticket.lastIndexOf(".");
  if (dot <= 0 || dot === ticket.length - 1) return null;
  const body = ticket.slice(0, dot);
  const mac = ticket.slice(dot + 1);
  if (!same(mac, sign(k, body))) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Partial<SignedTicket>;
  if (typeof row.exp !== "number" || row.exp < now) return null;
  if (typeof row.token !== "string" || typeof row.accountId !== "string" || typeof row.slug !== "string" || typeof row.appUrl !== "string") {
    return null;
  }
  if (!row.token || !row.accountId || !row.slug || !row.appUrl) return null;
  return { token: row.token, accountId: row.accountId, slug: row.slug, appUrl: row.appUrl };
}
