import "server-only";
import { createServiceSupabase } from "@/lib/supabase/service";
import { readTokenKey } from "@/server/calendar/crypto";
import { revokeToken } from "@/server/calendar/google";
import { loadConnections } from "@/server/calendar/store";
import { hubspotConfig } from "@/server/hubspot/config";
import { revokeRefresh } from "@/server/hubspot/oauth";
import { loadConnection } from "@/server/hubspot/store";
import { LOGO_BUCKET } from "@/server/logos/url";
import type { DeletionDeps } from "./run";

/**
 * Revokes the Google Calendar refresh token of each member id at Google, using the calendar
 * integration's own exported functions (loadConnection and revokeToken). The rows themselves are
 * deleted by the database functions. A token that cannot be read or revoked is logged and skipped,
 * so a Google outage does not block a deletion; the person can also revoke the app's access in
 * their Google account.
 */
export async function revokeCalendarTokens(memberIds: string[]): Promise<void> {
  if (memberIds.length === 0) return;
  const key = readTokenKey();
  if (!key) return;
  for (const memberId of memberIds) {
    try {
      const conns = await loadConnections(memberId, key);
      const google = conns.find((c) => c.provider === "google");
      if (google?.refreshToken && !(await revokeToken(fetch, google.refreshToken))) {
        console.error("Deletion: Google did not confirm a calendar token revocation");
      }
    } catch (e) {
      console.error("Deletion: could not revoke a calendar token", e instanceof Error ? e.message : e);
    }
  }
}

/** Reads a member's refresh token before a removal deletes the row, and returns the revocation to run after it. */
export async function prepareCalendarRevocation(memberId: string): Promise<() => Promise<void>> {
  const key = readTokenKey();
  if (!key) return async () => {};
  const conns = await loadConnections(memberId, key).catch(() => []);
  const token = conns.find((c) => c.provider === "google")?.refreshToken;
  if (!token) return async () => {};
  return async () => {
    if (!(await revokeToken(fetch, token))) console.error("Deletion: Google did not confirm a calendar token revocation");
  };
}

/** Revokes the workspace HubSpot refresh token. A failure is logged and skipped. */
export async function revokeHubSpotTokens(workspaceIds: string[]): Promise<void> {
  const cfg = hubspotConfig("");
  if (!cfg) return;
  for (const workspaceId of workspaceIds) {
    try {
      const row = await loadConnection(workspaceId);
      if (row?.refreshToken) await revokeRefresh(cfg.oauth, row.refreshToken);
    } catch (e) {
      console.error("Deletion: could not revoke a HubSpot token", e instanceof Error ? e.message : e);
    }
  }
}

/** The real dependencies: the secret-key client, the logos and receipts buckets and Google revocation. */
export function deletionDeps(): DeletionDeps {
  const service = createServiceSupabase();
  return {
    service,
    files: service.storage.from(LOGO_BUCKET),
    receipts: service.storage.from("receipts"),
    revokeCalendars: revokeCalendarTokens,
    revokeHubSpot: revokeHubSpotTokens,
  };
}
