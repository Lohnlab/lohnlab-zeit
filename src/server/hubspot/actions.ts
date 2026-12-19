"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { atLeast, context, dbMessage, fail, isId, refreshSoon, type Result } from "@/server/act";
import { createClient, setClientWebsite } from "@/server/clients";
import { refuseDemo } from "@/server/demo/guard";
import { createProjectWithClient, type OneStepProjectInput } from "@/server/projects";
import { suggestByName } from "@/domain/hubspot/match";
import { hubspotConfig, hubspotEnabled } from "./config";
import { revokeRefresh } from "./oauth";
import {
  clientHubSpotLink,
  projectHubSpotLinks,
  searchCache,
  type HubSpotHit,
} from "./query";
import { deleteConnection, loadConnection } from "./store";
import { syncHubSpot } from "./sync";
import { hubspotRecordUrl } from "./urls";

const HS_ID = /^[0-9]{1,20}$/;

export type HubSpotPageStatus = {
  enabled: boolean;
  connected: boolean;
  canManage: boolean;
  portalName: string | null;
  connectedByName: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  needsReconnect: boolean;
  companies: number;
  contacts: number;
  deals: number;
  linkedCompanies: number;
  linkedDeals: number;
};

export async function loadHubSpotPage(slug: string): Promise<Result<{ status: HubSpotPageStatus }>> {
  const c = await context(slug, "member");
  if (!c.ok) return c;
  const { db, m } = c.ctx;
  const canManage = atLeast(m.role, "admin");
  const enabled = hubspotEnabled();
  const { data: connected } = await db.rpc("hubspot_workspace_connected", { p_ws: m.workspaceId });
  let portalName: string | null = null;
  let connectedByName: string | null = null;
  let connectedAt: string | null = null;
  let lastSyncedAt: string | null = null;
  let lastError: string | null = null;
  let needsReconnect = false;
  if (canManage) {
    const { data } = await db.rpc("hubspot_connection_status", { p_ws: m.workspaceId });
    const row = Array.isArray(data) ? data[0] : null;
    if (row) {
      portalName = row.portal_name ?? null;
      connectedByName = row.connected_by_name ?? null;
      connectedAt = row.connected_at ?? null;
      lastSyncedAt = row.last_synced_at ?? null;
      lastError = row.last_error ?? null;
      needsReconnect = row.needs_reconnect === true;
    }
  }
  const counts = connected
    ? await Promise.all([
        db.from("hubspot_companies").select("hubspot_id", { count: "exact", head: true }).eq("workspace_id", m.workspaceId),
        db.from("hubspot_contacts").select("hubspot_id", { count: "exact", head: true }).eq("workspace_id", m.workspaceId),
        db.from("hubspot_deals").select("hubspot_id", { count: "exact", head: true }).eq("workspace_id", m.workspaceId),
        db.from("client_hubspot_links").select("client_id", { count: "exact", head: true }).eq("workspace_id", m.workspaceId),
        db.from("project_hubspot_links").select("project_id", { count: "exact", head: true }).eq("workspace_id", m.workspaceId),
      ])
    : null;
  return {
    ok: true,
    status: {
      enabled,
      connected: connected === true || needsReconnect,
      canManage,
      portalName,
      connectedByName,
      connectedAt,
      lastSyncedAt,
      lastError,
      needsReconnect,
      companies: counts?.[0].count ?? 0,
      contacts: counts?.[1].count ?? 0,
      deals: counts?.[2].count ?? 0,
      linkedCompanies: counts?.[3].count ?? 0,
      linkedDeals: counts?.[4].count ?? 0,
    },
  };
}

export async function refreshHubSpot(slug: string): Promise<Result> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  const r = await syncHubSpot(c.ctx.m.workspaceId, "full");
  refreshSoon();
  return r.ok ? { ok: true } : r;
}

export async function disconnectHubSpot(slug: string): Promise<Result> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  const row = await loadConnection(c.ctx.m.workspaceId);
  const cfg = hubspotConfig("");
  if (row?.refreshToken && cfg) await revokeRefresh(cfg.oauth, row.refreshToken);
  await deleteConnection(c.ctx.m.workspaceId);
  refreshSoon();
  return { ok: true };
}

export async function searchHubSpot(slug: string, query: string): Promise<Result<{ hits: HubSpotHit[] }>> {
  const c = await context(slug, "member");
  if (!c.ok) return c;
  const hits = await searchCache(c.ctx.db, c.ctx.m.workspaceId, query, 25);
  return { ok: true, hits };
}

export async function hubspotCreateReady(slug: string): Promise<Result<{ ready: boolean; canCreate: boolean }>> {
  const c = await context(slug, "member");
  if (!c.ok) return c;
  const { data } = await c.ctx.db.rpc("hubspot_workspace_connected", { p_ws: c.ctx.m.workspaceId });
  return { ok: true, ready: data === true, canCreate: atLeast(c.ctx.m.role, "manager") };
}

export async function loadClientHubSpot(slug: string, clientId: string) {
  const c = await context(slug, "member");
  if (!c.ok || !isId(clientId)) return null;
  return clientHubSpotLink(c.ctx.db, c.ctx.m.workspaceId, clientId);
}

export async function loadProjectHubSpot(slug: string, projectId: string) {
  const c = await context(slug, "member");
  if (!c.ok || !isId(projectId)) return [];
  return projectHubSpotLinks(c.ctx.db, c.ctx.m.workspaceId, projectId);
}

async function linkClient(db: SupabaseClient, workspaceId: string, memberId: string, clientId: string, companyId: string): Promise<Result> {
  const { error } = await db.from("client_hubspot_links").upsert(
    { workspace_id: workspaceId, client_id: clientId, hubspot_company_id: companyId, created_by: memberId },
    { onConflict: "workspace_id,client_id" },
  );
  if (error) return fail(dbMessage(error, "Diese HubSpot-Firma ist schon mit einem anderen Kunden verknüpft."));
  return { ok: true };
}

export async function linkClientToHubSpot(slug: string, clientId: string, companyId: string): Promise<Result> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "manager");
  if (!c.ok) return c;
  if (!isId(clientId) || !HS_ID.test(companyId)) return fail("Wähle einen Kunden und eine HubSpot-Firma.");
  const r = await linkClient(c.ctx.db, c.ctx.m.workspaceId, c.ctx.m.memberId, clientId, companyId);
  if (r.ok) refreshSoon();
  return r;
}

export async function linkProjectToHubSpot(slug: string, projectId: string, dealId: string): Promise<Result> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "manager");
  if (!c.ok) return c;
  if (!isId(projectId) || !HS_ID.test(dealId)) return fail("Wähle ein Projekt und einen HubSpot-Deal.");
  const { error } = await c.ctx.db.from("project_hubspot_links").upsert(
    { workspace_id: c.ctx.m.workspaceId, project_id: projectId, hubspot_deal_id: dealId, created_by: c.ctx.m.memberId },
    { onConflict: "workspace_id,project_id,hubspot_deal_id" },
  );
  if (error) return fail(dbMessage(error, "Dieser Deal ist schon mit einem anderen Projekt verknüpft."));
  refreshSoon();
  return { ok: true };
}

export async function createClientFromHubSpot(
  slug: string,
  companyId: string,
): Promise<Result<{ id: string; name: string; created: boolean }>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "manager");
  if (!c.ok) return c;
  if (!HS_ID.test(companyId)) return fail("Wähle eine HubSpot-Firma.");
  const { data: existing } = await c.ctx.db
    .from("client_hubspot_links")
    .select("client_id")
    .eq("workspace_id", c.ctx.m.workspaceId)
    .eq("hubspot_company_id", companyId)
    .maybeSingle();
  if (existing?.client_id) {
    const { data: client } = await c.ctx.db.from("clients").select("id, name").eq("id", existing.client_id).maybeSingle();
    if (client) return { ok: true, id: client.id as string, name: client.name as string, created: false };
  }
  const { data: company } = await c.ctx.db
    .from("hubspot_companies")
    .select("name, domain, website")
    .eq("workspace_id", c.ctx.m.workspaceId)
    .eq("hubspot_id", companyId)
    .maybeSingle();
  if (!company) return fail("Diese HubSpot-Firma ist nicht im Zwischenspeicher. Lies HubSpot erneut.");
  const name = String(company.name || company.domain || "Kunde").trim();
  const made = await createClient(slug, name);
  if (!made.ok) return made;
  const website = String(company.website || company.domain || "").trim();
  if (website) await setClientWebsite(slug, made.id, website).catch(() => null);
  const linked = await linkClient(c.ctx.db, c.ctx.m.workspaceId, c.ctx.m.memberId, made.id, companyId);
  if (!linked.ok) return linked;
  refreshSoon();
  return { ok: true, id: made.id, name, created: true };
}

export async function createProjectFromHubSpot(
  slug: string,
  dealId: string,
  input: Omit<OneStepProjectInput, "client" | "name"> & { name?: string },
): Promise<Result<{ id: string; clientId: string; name: string }>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const c = await context(slug, "manager");
  if (!c.ok) return c;
  if (!HS_ID.test(dealId)) return fail("Wähle einen HubSpot-Deal.");
  const { data: linked } = await c.ctx.db
    .from("project_hubspot_links")
    .select("project_id")
    .eq("workspace_id", c.ctx.m.workspaceId)
    .eq("hubspot_deal_id", dealId)
    .maybeSingle();
  if (linked?.project_id) {
    const { data: project } = await c.ctx.db.from("projects").select("id, name, client_id").eq("id", linked.project_id).maybeSingle();
    if (project) return { ok: true, id: project.id as string, clientId: project.client_id as string, name: project.name as string };
  }
  const { data: deal } = await c.ctx.db
    .from("hubspot_deals")
    .select("name, company_id")
    .eq("workspace_id", c.ctx.m.workspaceId)
    .eq("hubspot_id", dealId)
    .maybeSingle();
  if (!deal) return fail("Dieser HubSpot-Deal ist nicht im Zwischenspeicher. Lies HubSpot erneut.");
  if (!deal.company_id) return fail("Der Deal hat keine Firma. Verknüpfe zuerst die Firma.");
  const client = await createClientFromHubSpot(slug, deal.company_id as string);
  if (!client.ok) return client;
  if (!input.type) return fail("Wähle einen Projekttyp.");
  if (input.type === "retainer" && (!input.terms?.monthlyHours || !input.terms.startMonth)) {
    return fail("Ein Retainer braucht Stunden im Monat und den Beginn.");
  }
  const name = (input.name ?? "").trim() || String(deal.name || "Projekt");
  const made = await createProjectWithClient(slug, { ...input, client: { id: client.id }, name });
  if (!made.ok) return made;
  const link = await linkProjectToHubSpot(slug, made.id, dealId);
  if (!link.ok) return link;
  return { ok: true, id: made.id, clientId: made.clientId, name };
}

export type CompanyLinkRow = {
  companyId: string;
  name: string;
  domain: string | null;
  clientId: string | null;
  suggestionId: string | null;
  suggestionName: string | null;
  url: string | null;
};

export type DealLinkRow = {
  dealId: string;
  name: string;
  companyId: string | null;
  companyName: string | null;
  clientId: string | null;
  projectId: string | null;
  suggestionId: string | null;
  suggestionName: string | null;
  url: string | null;
};

function searchNeedle(query: string): string {
  return query.trim().replace(/[%_,]/g, " ").replace(/\s+/g, " ").slice(0, 80);
}

export async function loadHubSpotLinks(slug: string, query = ""): Promise<
  Result<{
    companies: CompanyLinkRow[];
    deals: DealLinkRow[];
    clients: { id: string; name: string }[];
    projects: { id: string; name: string; clientId: string }[];
    companyCount: number;
    dealCount: number;
    openCompanies: number;
    openDeals: number;
  }>
> {
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  const ws = c.ctx.m.workspaceId;
  const db = c.ctx.db;
  const needle = searchNeedle(query);
  const searching = needle.length >= 2;
  const companyQuery = db.from("hubspot_companies").select("hubspot_id, name, domain").eq("workspace_id", ws).order("name").limit(40);
  const dealQuery = db.from("hubspot_deals").select("hubspot_id, name, company_id").eq("workspace_id", ws).order("name").limit(40);
  const [companies, deals, clients, projects, clientLinks, projectLinks, portal, companyCount, dealCount, linkedCompanies, linkedDeals] = await Promise.all([
    searching ? companyQuery.or(`name.ilike.%${needle}%,domain.ilike.%${needle}%`) : Promise.resolve({ data: [], error: null }),
    searching ? dealQuery.ilike("name", `%${needle}%`) : Promise.resolve({ data: [], error: null }),
    db.from("clients").select("id, name, archived_at").eq("workspace_id", ws).is("archived_at", null).order("name"),
    db.from("projects").select("id, name, client_id, archived_at").eq("workspace_id", ws).is("archived_at", null).order("name"),
    db.from("client_hubspot_links").select("client_id, hubspot_company_id").eq("workspace_id", ws),
    db.from("project_hubspot_links").select("project_id, hubspot_deal_id").eq("workspace_id", ws),
    db.rpc("hubspot_portal_for_links", { p_ws: ws }),
    db.from("hubspot_companies").select("hubspot_id", { count: "exact", head: true }).eq("workspace_id", ws),
    db.from("hubspot_deals").select("hubspot_id", { count: "exact", head: true }).eq("workspace_id", ws),
    db.from("client_hubspot_links").select("client_id", { count: "exact", head: true }).eq("workspace_id", ws),
    db.from("project_hubspot_links").select("project_id", { count: "exact", head: true }).eq("workspace_id", ws),
  ]);
  const p = Array.isArray(portal.data) ? portal.data[0] : null;
  const clientByCompany = new Map((clientLinks.data ?? []).map((r) => [r.hubspot_company_id as string, r.client_id as string]));
  const projectByDeal = new Map((projectLinks.data ?? []).map((r) => [r.hubspot_deal_id as string, r.project_id as string]));
  const clientList = (clients.data ?? []).map((r) => ({ id: r.id as string, name: r.name as string }));
  const projectList = (projects.data ?? []).map((r) => ({ id: r.id as string, name: r.name as string, clientId: r.client_id as string }));
  const companyIds = [...new Set((deals.data ?? []).map((r) => r.company_id as string | null).filter((id): id is string => Boolean(id)))];
  const named = companyIds.length
    ? await db.from("hubspot_companies").select("hubspot_id, name").eq("workspace_id", ws).in("hubspot_id", companyIds)
    : { data: [] as { hubspot_id: string; name: string }[] };
  const companyName = new Map([
    ...(companies.data ?? []).map((r) => [r.hubspot_id as string, r.name as string] as const),
    ...(named.data ?? []).map((r) => [r.hubspot_id as string, r.name as string] as const),
  ]);
  const openCompanyRows = (companies.data ?? []).filter((row) => !clientByCompany.has(row.hubspot_id as string)).slice(0, 20);
  const openDealRows = (deals.data ?? []).filter((row) => !projectByDeal.has(row.hubspot_id as string)).slice(0, 20);

  return {
    ok: true,
    companyCount: companyCount.count ?? 0,
    dealCount: dealCount.count ?? 0,
    openCompanies: Math.max(0, (companyCount.count ?? 0) - (linkedCompanies.count ?? 0)),
    openDeals: Math.max(0, (dealCount.count ?? 0) - (linkedDeals.count ?? 0)),
    companies: openCompanyRows.map((row) => {
      const clientId = clientByCompany.get(row.hubspot_id as string) ?? null;
      const suggestion = clientId ? null : suggestByName(String(row.name ?? ""), clientList);
      return {
        companyId: row.hubspot_id as string,
        name: (row.name as string) || String(row.hubspot_id),
        domain: (row.domain as string | null) ?? null,
        clientId,
        suggestionId: suggestion?.id ?? null,
        suggestionName: suggestion?.name ?? null,
        url: p ? hubspotRecordUrl(String(p.ui_domain), String(p.portal_id), "company", row.hubspot_id as string) : null,
      };
    }),
    deals: openDealRows.map((row) => {
      const companyId = (row.company_id as string | null) ?? null;
      const clientId = companyId ? (clientByCompany.get(companyId) ?? null) : null;
      const projectId = projectByDeal.get(row.hubspot_id as string) ?? null;
      const pool = clientId ? projectList.filter((x) => x.clientId === clientId) : [];
      const suggestion = projectId || !clientId ? null : suggestByName(String(row.name ?? ""), pool);
      return {
        dealId: row.hubspot_id as string,
        name: (row.name as string) || String(row.hubspot_id),
        companyId,
        companyName: companyId ? (companyName.get(companyId) ?? null) : null,
        clientId,
        projectId,
        suggestionId: suggestion?.id ?? null,
        suggestionName: suggestion?.name ?? null,
        url: p ? hubspotRecordUrl(String(p.ui_domain), String(p.portal_id), "deal", row.hubspot_id as string) : null,
      };
    }),
    clients: clientList,
    projects: projectList,
  };
}

export async function listCompanyDeals(slug: string, companyId: string): Promise<Result<{ deals: { id: string; name: string; amount: string | null; pipeline: string | null; stage: string | null; url: string | null }[] }>> {
  const c = await context(slug, "manager");
  if (!c.ok) return c;
  if (!HS_ID.test(companyId)) return fail("Wähle eine HubSpot-Firma.");
  const ws = c.ctx.m.workspaceId;
  const [{ data: deals }, { data: pipelines }, { data: portal }] = await Promise.all([
    c.ctx.db.from("hubspot_deals").select("hubspot_id, name, amount, pipeline_id, stage_id").eq("workspace_id", ws).eq("company_id", companyId).order("name"),
    c.ctx.db.from("hubspot_pipelines").select("hubspot_id, label, stages").eq("workspace_id", ws),
    c.ctx.db.rpc("hubspot_portal_for_links", { p_ws: ws }),
  ]);
  const p = Array.isArray(portal) ? portal[0] : null;
  const pipe = new Map((pipelines ?? []).map((x) => [x.hubspot_id as string, x]));
  return {
    ok: true,
    deals: (deals ?? []).map((d) => {
      const pipeline = d.pipeline_id ? pipe.get(d.pipeline_id as string) : null;
      const stages = Array.isArray(pipeline?.stages) ? (pipeline!.stages as { id: string; label: string }[]) : [];
      const stage = stages.find((s) => s.id === d.stage_id)?.label ?? null;
      return {
        id: d.hubspot_id as string,
        name: (d.name as string) || String(d.hubspot_id),
        amount: (d.amount as string | null) ?? null,
        pipeline: (pipeline?.label as string | undefined) ?? null,
        stage,
        url: p ? hubspotRecordUrl(String(p.ui_domain), String(p.portal_id), "deal", d.hubspot_id as string) : null,
      };
    }),
  };
}

export async function listHubSpotPipelines(slug: string) {
  const c = await context(slug, "member");
  if (!c.ok) return c;
  const { data, error } = await c.ctx.db.from("hubspot_pipelines").select("hubspot_id, label, stages").eq("workspace_id", c.ctx.m.workspaceId).order("label");
  if (error) return fail(error.message);
  return { ok: true as const, pipelines: data ?? [] };
}
