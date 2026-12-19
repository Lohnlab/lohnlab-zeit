import "server-only";
import { listCompanies, listContacts, listDeals, listPipelines, hubspotErrorMessage } from "./client";
import {
  accessTokenFor,
  loadConnection,
  pruneCache,
  setSyncState,
  writeCompanies,
  writeContacts,
  writeDeals,
  writePipelines,
} from "./store";

const DAY_MS = 24 * 60 * 60 * 1000;

export type SyncResult = { ok: true; full: boolean } | { ok: false; error: string };

/** Reads companies, contacts, deals and deal pipelines into the cache. */
export async function syncHubSpot(workspaceId: string, mode: "full" | "auto" = "auto"): Promise<SyncResult> {
  const connection = await loadConnection(workspaceId);
  if (!connection) return { ok: false, error: "HubSpot ist nicht verbunden." };
  const token = await accessTokenFor(workspaceId);
  if (!token) return { ok: false, error: "HubSpot teilt die Daten nicht mehr. Verbindet das Konto erneut." };

  const lastFull = connection.lastFullSyncAt ? Date.parse(connection.lastFullSyncAt) : 0;
  const full = mode === "full" || !connection.lastSyncedAt || !lastFull || Date.now() - lastFull >= DAY_MS;
  const since = full ? null : connection.lastSyncedAt;

  try {
    const [companies, contacts, deals, pipelines] = await Promise.all([
      listCompanies(token, since),
      listContacts(token, since),
      listDeals(token, since),
      listPipelines(token),
    ]);
    await writeCompanies(workspaceId, companies);
    await writeContacts(workspaceId, contacts);
    await writeDeals(workspaceId, deals);
    await writePipelines(workspaceId, pipelines);
    if (full) {
      await pruneCache(workspaceId, {
        companies: companies.map((r) => r.id),
        contacts: contacts.map((r) => r.id),
        deals: deals.map((r) => r.id),
        pipelines: pipelines.map((r) => r.id),
      });
    }
    const now = new Date().toISOString();
    await setSyncState(workspaceId, { lastSyncedAt: now, lastFullSyncAt: full ? now : undefined, lastError: null });
    return { ok: true, full };
  } catch (error) {
    const message = hubspotErrorMessage(error);
    await setSyncState(workspaceId, { lastError: message });
    return { ok: false, error: message };
  }
}
