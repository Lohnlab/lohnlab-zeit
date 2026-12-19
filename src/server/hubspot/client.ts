// Read-only HubSpot CRM client. GET and search POST only. Pagination, batch associations and
// 429 Retry-After follow the Cockpit and Verwaltung readers. Nothing is written to HubSpot.

import { hubspotApiBase } from "./config";

export type FetchOptions = {
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
};

export class HubSpotHttpError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
  ) {
    super(`HubSpot ${path.split("?")[0]} answered ${status}`);
  }
}

export function hubspotErrorMessage(error: unknown): string {
  if (error instanceof HubSpotHttpError) {
    if (error.status === 401) return "HubSpot hat den Zugang abgelehnt. Verbindet das Konto erneut.";
    if (error.status === 403) return "Das HubSpot-Konto darf diese Daten nicht lesen.";
    if (error.status === 429) return "HubSpot begrenzt gerade die Anfragen. Versuch es in einer Minute erneut.";
    return "HubSpot hat nicht geantwortet. Versuch es in einer Minute erneut.";
  }
  return "HubSpot war nicht erreichbar. Versuch es in einer Minute erneut.";
}

type CrmObject = {
  id: string;
  properties?: Record<string, string | null>;
  associations?: Record<string, { results?: { id?: string }[] }>;
  updatedAt?: string;
};

async function request<T>(path: string, token: string, init: RequestInit, options: FetchOptions): Promise<T> {
  const doFetch = options.fetch ?? ((url: string, req?: RequestInit) => fetch(url, req));
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxRetries = options.maxRetries ?? 5;
  let retries = 0;
  for (;;) {
    const res = await doFetch(`${hubspotApiBase()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
    });
    if (res.status === 429) {
      if (++retries > maxRetries) throw new HubSpotHttpError(path, 429);
      const seconds = Number(res.headers.get("Retry-After"));
      await sleep(Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds : 2, 30) * 1000);
      continue;
    }
    if (!res.ok) throw new HubSpotHttpError(path, res.status);
    if (res.status === 204) return {} as T;
    return (await res.json()) as T;
  }
}

async function listObjects(
  token: string,
  object: "companies" | "contacts" | "deals",
  properties: string[],
  associations: string[],
  options: FetchOptions,
  since?: string | null,
): Promise<CrmObject[]> {
  const out: CrmObject[] = [];
  if (since) {
    let after: string | undefined;
    for (;;) {
      const body = {
        filterGroups: [{ filters: [{ propertyName: "hs_lastmodifieddate", operator: "GTE", value: String(Date.parse(since)) }] }],
        properties,
        limit: 100,
        ...(after ? { after } : {}),
      };
      const page = await request<{ results?: CrmObject[]; paging?: { next?: { after?: string } } }>(
        `/crm/v3/objects/${object}/search`,
        token,
        { method: "POST", body: JSON.stringify(body) },
        options,
      );
      out.push(...(page.results ?? []));
      after = page.paging?.next?.after;
      if (!after || out.length >= 20_000) break;
    }
    if (associations.length) await fillAssociations(token, object, associations, out, options);
    return out;
  }

  let after: string | undefined;
  for (;;) {
    const q = new URLSearchParams({ limit: "100", properties: properties.join(",") });
    if (associations.length) q.set("associations", associations.join(","));
    if (after) q.set("after", after);
    const page = await request<{ results?: CrmObject[]; paging?: { next?: { after?: string } } }>(
      `/crm/v3/objects/${object}?${q}`,
      token,
      { method: "GET" },
      options,
    );
    out.push(...(page.results ?? []));
    after = page.paging?.next?.after;
    if (!after || out.length >= 20_000) break;
  }
  return out;
}

async function fillAssociations(
  token: string,
  from: string,
  toTypes: string[],
  rows: CrmObject[],
  options: FetchOptions,
) {
  for (const to of toTypes) {
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100);
      const page = await request<{ results?: { from?: { id?: string }; to?: { toObjectId?: string | number; id?: string }[] }[] }>(
        `/crm/v4/associations/${from}/${to}/batch/read`,
        token,
        { method: "POST", body: JSON.stringify({ inputs: chunk.map((r) => ({ id: r.id })) }) },
        options,
      );
      const byFrom = new Map((page.results ?? []).map((r) => [String(r.from?.id ?? ""), r.to ?? []]));
      for (const row of chunk) {
        const ids = (byFrom.get(row.id) ?? [])
          .map((t) => String(t.toObjectId ?? t.id ?? ""))
          .filter((id) => /^[0-9]{1,20}$/.test(id));
        row.associations = { ...(row.associations ?? {}), [to]: { results: ids.map((id) => ({ id })) } };
      }
    }
  }
}

function firstAssoc(row: CrmObject, type: string): string | null {
  const id = row.associations?.[type]?.results?.[0]?.id;
  return id && /^[0-9]{1,20}$/.test(id) ? id : null;
}

function prop(row: CrmObject, name: string): string {
  const v = row.properties?.[name];
  return typeof v === "string" ? v : "";
}

export async function listCompanies(token: string, since: string | null, options: FetchOptions = {}) {
  const rows = await listObjects(token, "companies", ["name", "domain", "website", "hs_lastmodifieddate"], [], options, since);
  return rows
    .filter((r) => /^[0-9]{1,20}$/.test(r.id))
    .map((r) => ({
      id: r.id,
      name: prop(r, "name") || prop(r, "domain") || r.id,
      domain: prop(r, "domain") || null,
      website: prop(r, "website") || null,
      updatedAt: prop(r, "hs_lastmodifieddate") || r.updatedAt || null,
    }));
}

export async function listContacts(token: string, since: string | null, options: FetchOptions = {}) {
  const rows = await listObjects(
    token,
    "contacts",
    ["firstname", "lastname", "email", "hs_lastmodifieddate"],
    ["companies"],
    options,
    since,
  );
  return rows
    .filter((r) => /^[0-9]{1,20}$/.test(r.id))
    .map((r) => ({
      id: r.id,
      firstName: prop(r, "firstname"),
      lastName: prop(r, "lastname"),
      email: prop(r, "email") || null,
      companyId: firstAssoc(r, "companies"),
      updatedAt: prop(r, "hs_lastmodifieddate") || r.updatedAt || null,
    }));
}

export async function listDeals(token: string, since: string | null, options: FetchOptions = {}) {
  const rows = await listObjects(
    token,
    "deals",
    ["dealname", "pipeline", "dealstage", "amount", "hs_lastmodifieddate"],
    ["companies"],
    options,
    since,
  );
  return rows
    .filter((r) => /^[0-9]{1,20}$/.test(r.id))
    .map((r) => ({
      id: r.id,
      name: prop(r, "dealname") || r.id,
      pipelineId: prop(r, "pipeline") || null,
      stageId: prop(r, "dealstage") || null,
      amount: prop(r, "amount") || null,
      companyId: firstAssoc(r, "companies"),
      updatedAt: prop(r, "hs_lastmodifieddate") || r.updatedAt || null,
    }));
}

export async function listPipelines(token: string, options: FetchOptions = {}) {
  const page = await request<{ results?: { id?: string; label?: string; stages?: { id?: string; label?: string }[] }[] }>(
    "/crm/v3/pipelines/deals",
    token,
    { method: "GET" },
    options,
  );
  return (page.results ?? [])
    .filter((p) => p.id)
    .map((p) => ({
      id: String(p.id),
      label: String(p.label ?? p.id),
      stages: (p.stages ?? []).filter((s) => s.id).map((s) => ({ id: String(s.id), label: String(s.label ?? s.id) })),
    }));
}
