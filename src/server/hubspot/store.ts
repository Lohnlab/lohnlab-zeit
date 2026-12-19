import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceSupabase } from "@/lib/supabase/service";
import { decryptToken, encryptToken, readTokenKey } from "@/server/calendar/crypto";
import { hubspotConfig, hubspotEnabled } from "./config";
import { refreshAccess, type TokenSet } from "./oauth";

// HubSpot tokens and cache writes. The API role has no privilege on hubspot_connections.
// Every function takes the workspace id from a checked membership or a cron loop.

const db = (): SupabaseClient => createServiceSupabase();

function key(): Buffer {
  const k = readTokenKey();
  if (!k) throw new Error("CALENDAR_TOKEN_KEY is not set.");
  return k;
}

export { hubspotEnabled };

export type ConnectionRow = {
  workspaceId: string;
  portalId: string;
  portalName: string;
  uiDomain: string;
  refreshToken: string | null;
  accessToken: string | null;
  accessExpiresAt: string | null;
  needsReconnect: boolean;
  lastSyncedAt: string | null;
  lastFullSyncAt: string | null;
};

export async function loadConnection(workspaceId: string): Promise<ConnectionRow | null> {
  const { data, error } = await db()
    .from("hubspot_connections")
    .select(
      "portal_id, portal_name, ui_domain, refresh_token_ciphertext, access_token_ciphertext, access_token_expires_at, needs_reconnect, last_synced_at, last_full_sync_at",
    )
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error("Could not read the HubSpot connection.");
  if (!data) return null;
  let refreshToken: string | null = null;
  let accessToken: string | null = null;
  try {
    refreshToken = decryptToken(data.refresh_token_ciphertext as string, key(), workspaceId);
  } catch {
    refreshToken = null;
  }
  if (data.access_token_ciphertext) {
    try {
      accessToken = decryptToken(data.access_token_ciphertext as string, key(), workspaceId);
    } catch {
      accessToken = null;
    }
  }
  return {
    workspaceId,
    portalId: data.portal_id as string,
    portalName: (data.portal_name as string) ?? "",
    uiDomain: (data.ui_domain as string) || "app.hubspot.com",
    refreshToken,
    accessToken,
    accessExpiresAt: (data.access_token_expires_at as string | null) ?? null,
    needsReconnect: data.needs_reconnect === true,
    lastSyncedAt: (data.last_synced_at as string | null) ?? null,
    lastFullSyncAt: (data.last_full_sync_at as string | null) ?? null,
  };
}

export async function saveConnection(input: {
  workspaceId: string;
  memberId: string;
  tokens: TokenSet;
  portalId: string;
  portalName: string;
  uiDomain: string;
}): Promise<boolean> {
  const expires = new Date(Date.now() + Math.max(60, input.tokens.expiresIn - 60) * 1000).toISOString();
  const { error } = await db()
    .from("hubspot_connections")
    .upsert(
      {
        workspace_id: input.workspaceId,
        portal_id: input.portalId,
        portal_name: input.portalName.slice(0, 300),
        ui_domain: input.uiDomain,
        refresh_token_ciphertext: encryptToken(input.tokens.refreshToken, key(), input.workspaceId),
        access_token_ciphertext: encryptToken(input.tokens.accessToken, key(), input.workspaceId),
        access_token_expires_at: expires,
        scopes: input.tokens.scopes,
        needs_reconnect: false,
        connected_by: input.memberId,
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: "workspace_id" },
    );
  return !error;
}

export async function markReconnect(workspaceId: string, message: string): Promise<void> {
  await db()
    .from("hubspot_connections")
    .update({ needs_reconnect: true, last_error: message.slice(0, 500) })
    .eq("workspace_id", workspaceId);
}

export async function setSyncState(
  workspaceId: string,
  patch: { lastSyncedAt?: string; lastFullSyncAt?: string; lastError?: string | null },
): Promise<void> {
  await db()
    .from("hubspot_connections")
    .update({
      ...(patch.lastSyncedAt ? { last_synced_at: patch.lastSyncedAt } : {}),
      ...(patch.lastFullSyncAt ? { last_full_sync_at: patch.lastFullSyncAt } : {}),
      ...(patch.lastError !== undefined ? { last_error: patch.lastError } : {}),
    })
    .eq("workspace_id", workspaceId);
}

/** A fresh access token, refreshing when it expires within a minute. */
export async function accessTokenFor(workspaceId: string): Promise<string | null> {
  const row = await loadConnection(workspaceId);
  if (!row?.refreshToken || row.needsReconnect) return null;
  const stillGood =
    row.accessToken && row.accessExpiresAt && Date.parse(row.accessExpiresAt) - Date.now() > 60_000;
  if (stillGood) return row.accessToken;
  const cfg = hubspotConfig("");
  if (!cfg) return null;
  try {
    const next = await refreshAccess(cfg.oauth, row.refreshToken);
    const expires = new Date(Date.now() + Math.max(60, next.expiresIn - 60) * 1000).toISOString();
    await db()
      .from("hubspot_connections")
      .update({
        access_token_ciphertext: encryptToken(next.accessToken, key(), workspaceId),
        refresh_token_ciphertext: encryptToken(next.refreshToken, key(), workspaceId),
        access_token_expires_at: expires,
        needs_reconnect: false,
        last_error: null,
      })
      .eq("workspace_id", workspaceId);
    return next.accessToken;
  } catch {
    await markReconnect(workspaceId, "HubSpot teilt die Daten nicht mehr. Verbindet das Konto erneut.");
    return null;
  }
}

export async function deleteConnection(workspaceId: string): Promise<void> {
  const client = db();
  await client.from("project_hubspot_links").delete().eq("workspace_id", workspaceId);
  await client.from("client_hubspot_links").delete().eq("workspace_id", workspaceId);
  await client.from("hubspot_deals").delete().eq("workspace_id", workspaceId);
  await client.from("hubspot_contacts").delete().eq("workspace_id", workspaceId);
  await client.from("hubspot_companies").delete().eq("workspace_id", workspaceId);
  await client.from("hubspot_pipelines").delete().eq("workspace_id", workspaceId);
  await client.from("hubspot_connections").delete().eq("workspace_id", workspaceId);
}

export async function connectedWorkspaces(): Promise<string[]> {
  const { data } = await db().from("hubspot_connections").select("workspace_id").eq("needs_reconnect", false);
  return (data ?? []).map((r) => r.workspace_id as string);
}

type Upsert = Record<string, unknown>;

async function upsertRows(table: string, rows: Upsert[]): Promise<void> {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await db().from(table).upsert(rows.slice(i, i + 200));
    if (error) throw new Error(`Could not store HubSpot ${table}.`);
  }
}

export async function writeCompanies(workspaceId: string, rows: { id: string; name: string; domain: string | null; website: string | null; updatedAt: string | null }[]) {
  await upsertRows(
    "hubspot_companies",
    rows.map((r) => ({
      workspace_id: workspaceId,
      hubspot_id: r.id,
      name: r.name.slice(0, 500),
      domain: r.domain?.slice(0, 300) ?? null,
      website: r.website?.slice(0, 500) ?? null,
      updated_at: r.updatedAt,
    })),
  );
}

export async function writeContacts(
  workspaceId: string,
  rows: { id: string; firstName: string; lastName: string; email: string | null; companyId: string | null; updatedAt: string | null }[],
) {
  await upsertRows(
    "hubspot_contacts",
    rows.map((r) => ({
      workspace_id: workspaceId,
      hubspot_id: r.id,
      first_name: r.firstName.slice(0, 200),
      last_name: r.lastName.slice(0, 200),
      email: r.email?.slice(0, 320) ?? null,
      company_id: r.companyId,
      updated_at: r.updatedAt,
    })),
  );
}

export async function writeDeals(
  workspaceId: string,
  rows: {
    id: string;
    name: string;
    pipelineId: string | null;
    stageId: string | null;
    amount: string | null;
    companyId: string | null;
    updatedAt: string | null;
  }[],
) {
  await upsertRows(
    "hubspot_deals",
    rows.map((r) => ({
      workspace_id: workspaceId,
      hubspot_id: r.id,
      name: r.name.slice(0, 500),
      pipeline_id: r.pipelineId,
      stage_id: r.stageId,
      amount: r.amount?.slice(0, 40) ?? null,
      company_id: r.companyId,
      updated_at: r.updatedAt,
    })),
  );
}

export async function writePipelines(
  workspaceId: string,
  rows: { id: string; label: string; stages: { id: string; label: string }[] }[],
) {
  await upsertRows(
    "hubspot_pipelines",
    rows.map((r) => ({
      workspace_id: workspaceId,
      hubspot_id: r.id,
      label: r.label.slice(0, 300),
      stages: r.stages,
    })),
  );
}

/** Full sync: drop cache rows HubSpot no longer returned. Links stay until an admin changes them. */
export async function pruneCache(workspaceId: string, keep: { companies: string[]; contacts: string[]; deals: string[]; pipelines: string[] }) {
  const client = db();
  const drop = async (table: string, ids: string[]) => {
    if (!ids.length) {
      await client.from(table).delete().eq("workspace_id", workspaceId);
      return;
    }
    const { data } = await client.from(table).select("hubspot_id").eq("workspace_id", workspaceId);
    const gone = (data ?? []).map((r) => r.hubspot_id as string).filter((id) => !ids.includes(id));
    for (let i = 0; i < gone.length; i += 100) {
      await client.from(table).delete().eq("workspace_id", workspaceId).in("hubspot_id", gone.slice(i, i + 100));
    }
  };
  await drop("hubspot_companies", keep.companies);
  await drop("hubspot_contacts", keep.contacts);
  await drop("hubspot_deals", keep.deals);
  await drop("hubspot_pipelines", keep.pipelines);
}
