import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hubspotRecordUrl } from "./urls";

export type HubSpotHit = {
  kind: "company" | "contact" | "deal";
  id: string;
  name: string;
  detail: string;
  companyId: string | null;
  url: string | null;
  clientId: string | null;
  projectId: string | null;
};

type Portal = { portalId: string; uiDomain: string };

async function portalOf(db: SupabaseClient, workspaceId: string): Promise<Portal | null> {
  const { data } = await db.rpc("hubspot_portal_for_links", { p_ws: workspaceId });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.portal_id) return null;
  return { portalId: String(row.portal_id), uiDomain: String(row.ui_domain || "app.hubspot.com") };
}

function contactName(first: string, last: string, email: string | null): string {
  const name = `${first} ${last}`.trim();
  return name || email || "Kontakt";
}

function matches(query: string, ...parts: (string | null | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return parts.some((p) => (p ?? "").toLowerCase().includes(q));
}

export async function searchCache(db: SupabaseClient, workspaceId: string, query: string, limit = 20): Promise<HubSpotHit[]> {
  const portal = await portalOf(db, workspaceId);
  const [companies, contacts, deals, clientLinks, projectLinks] = await Promise.all([
    db.from("hubspot_companies").select("hubspot_id, name, domain, website").eq("workspace_id", workspaceId).limit(5000),
    db.from("hubspot_contacts").select("hubspot_id, first_name, last_name, email, company_id").eq("workspace_id", workspaceId).limit(5000),
    db.from("hubspot_deals").select("hubspot_id, name, amount, company_id").eq("workspace_id", workspaceId).limit(5000),
    db.from("client_hubspot_links").select("client_id, hubspot_company_id").eq("workspace_id", workspaceId),
    db.from("project_hubspot_links").select("project_id, hubspot_deal_id").eq("workspace_id", workspaceId),
  ]);
  const clientOf = new Map((clientLinks.data ?? []).map((r) => [r.hubspot_company_id as string, r.client_id as string]));
  const projectOf = new Map((projectLinks.data ?? []).map((r) => [r.hubspot_deal_id as string, r.project_id as string]));
  const companyName = new Map((companies.data ?? []).map((c) => [c.hubspot_id as string, c.name as string]));
  const hits: HubSpotHit[] = [];

  for (const c of companies.data ?? []) {
    if (!matches(query, c.name as string, c.domain as string | null, c.website as string | null)) continue;
    hits.push({
      kind: "company",
      id: c.hubspot_id as string,
      name: (c.name as string) || (c.domain as string) || String(c.hubspot_id),
      detail: (c.domain as string | null) ?? "",
      companyId: c.hubspot_id as string,
      url: portal ? hubspotRecordUrl(portal.uiDomain, portal.portalId, "company", c.hubspot_id as string) : null,
      clientId: clientOf.get(c.hubspot_id as string) ?? null,
      projectId: null,
    });
  }
  for (const c of contacts.data ?? []) {
    const name = contactName(c.first_name as string, c.last_name as string, c.email as string | null);
    if (!matches(query, name, c.email as string | null, companyName.get((c.company_id as string) ?? "") ?? "")) continue;
    hits.push({
      kind: "contact",
      id: c.hubspot_id as string,
      name,
      detail: [(c.email as string | null) ?? "", companyName.get((c.company_id as string) ?? "") ?? ""].filter(Boolean).join(", "),
      companyId: (c.company_id as string | null) ?? null,
      url: portal ? hubspotRecordUrl(portal.uiDomain, portal.portalId, "contact", c.hubspot_id as string) : null,
      clientId: c.company_id ? (clientOf.get(c.company_id as string) ?? null) : null,
      projectId: null,
    });
  }
  for (const d of deals.data ?? []) {
    if (!matches(query, d.name as string, companyName.get((d.company_id as string) ?? "") ?? "")) continue;
    hits.push({
      kind: "deal",
      id: d.hubspot_id as string,
      name: (d.name as string) || String(d.hubspot_id),
      detail: [companyName.get((d.company_id as string) ?? "") ?? "", d.amount ? String(d.amount) : ""].filter(Boolean).join(", "),
      companyId: (d.company_id as string | null) ?? null,
      url: portal ? hubspotRecordUrl(portal.uiDomain, portal.portalId, "deal", d.hubspot_id as string) : null,
      clientId: d.company_id ? (clientOf.get(d.company_id as string) ?? null) : null,
      projectId: projectOf.get(d.hubspot_id as string) ?? null,
    });
  }
  return hits.slice(0, limit);
}

/** One cached record by HubSpot id. */
export async function resolveCache(
  db: SupabaseClient,
  workspaceId: string,
  kind: "company" | "contact" | "deal",
  hubspotId: string,
): Promise<HubSpotHit | null> {
  const hits = await searchCache(db, workspaceId, "", 20_000);
  return hits.find((h) => h.kind === kind && h.id === hubspotId) ?? null;
}

/** Search strings per linked project, for the time picker. */
export async function hubspotSearchByProject(
  db: SupabaseClient,
  workspaceId: string,
  projects: { id: string; clientId: string }[],
): Promise<Map<string, string>> {
  const [clientLinks, projectLinks, companies, contacts, deals] = await Promise.all([
    db.from("client_hubspot_links").select("client_id, hubspot_company_id").eq("workspace_id", workspaceId),
    db.from("project_hubspot_links").select("project_id, hubspot_deal_id").eq("workspace_id", workspaceId),
    db.from("hubspot_companies").select("hubspot_id, name, domain").eq("workspace_id", workspaceId),
    db.from("hubspot_contacts").select("first_name, last_name, email, company_id").eq("workspace_id", workspaceId),
    db.from("hubspot_deals").select("hubspot_id, name").eq("workspace_id", workspaceId),
  ]);
  if (clientLinks.error || companies.error) return new Map();
  const company = new Map((companies.data ?? []).map((c) => [c.hubspot_id as string, c]));
  const companyOfClient = new Map((clientLinks.data ?? []).map((r) => [r.client_id as string, r.hubspot_company_id as string]));
  const dealName = new Map((deals.data ?? []).map((d) => [d.hubspot_id as string, d.name as string]));
  const dealsOfProject = new Map<string, string[]>();
  for (const row of projectLinks.data ?? []) {
    const list = dealsOfProject.get(row.project_id as string) ?? [];
    list.push(dealName.get(row.hubspot_deal_id as string) ?? "");
    dealsOfProject.set(row.project_id as string, list);
  }
  const contactsOf = new Map<string, string[]>();
  for (const c of contacts.data ?? []) {
    const id = c.company_id as string | null;
    if (!id) continue;
    const list = contactsOf.get(id) ?? [];
    list.push(`${c.first_name ?? ""} ${c.last_name ?? ""} ${c.email ?? ""}`.trim());
    contactsOf.set(id, list);
  }
  const out = new Map<string, string>();
  for (const p of projects) {
    const companyId = companyOfClient.get(p.clientId);
    const firm = companyId ? company.get(companyId) : undefined;
    const parts = [
      firm?.name as string | undefined,
      firm?.domain as string | undefined,
      ...(companyId ? (contactsOf.get(companyId) ?? []) : []),
      ...(dealsOfProject.get(p.id) ?? []),
    ].filter(Boolean);
    if (parts.length) out.set(p.id, parts.join(" "));
  }
  return out;
}

export async function clientHubSpotLink(db: SupabaseClient, workspaceId: string, clientId: string) {
  const portal = await portalOf(db, workspaceId);
  const { data } = await db
    .from("client_hubspot_links")
    .select("hubspot_company_id")
    .eq("workspace_id", workspaceId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (!data?.hubspot_company_id) return null;
  const { data: company } = await db
    .from("hubspot_companies")
    .select("name")
    .eq("workspace_id", workspaceId)
    .eq("hubspot_id", data.hubspot_company_id)
    .maybeSingle();
  return {
    companyId: data.hubspot_company_id as string,
    name: (company?.name as string | undefined) ?? "HubSpot",
    url: portal ? hubspotRecordUrl(portal.uiDomain, portal.portalId, "company", data.hubspot_company_id as string) : null,
  };
}

export async function projectHubSpotLinks(db: SupabaseClient, workspaceId: string, projectId: string) {
  const portal = await portalOf(db, workspaceId);
  const { data } = await db.from("project_hubspot_links").select("hubspot_deal_id").eq("workspace_id", workspaceId).eq("project_id", projectId);
  const ids = (data ?? []).map((r) => r.hubspot_deal_id as string);
  if (!ids.length) return [];
  const { data: deals } = await db.from("hubspot_deals").select("hubspot_id, name").eq("workspace_id", workspaceId).in("hubspot_id", ids);
  const names = new Map((deals ?? []).map((d) => [d.hubspot_id as string, d.name as string]));
  return ids.map((id) => ({
    dealId: id,
    name: names.get(id) ?? "Deal",
    url: portal ? hubspotRecordUrl(portal.uiDomain, portal.portalId, "deal", id) : null,
  }));
}
