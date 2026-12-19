/**
 * A local fake of the HubSpot OAuth and CRM read endpoints the tracker uses.
 *
 *   pnpm fake-hubspot                 listens on http://localhost:4797
 *   FAKE_HUBSPOT_PORT=4796 pnpm fake-hubspot
 *
 * Point the app at it with HUBSPOT_API_BASE_URL=http://localhost:4797, and set
 * HUBSPOT_OAUTH_CLIENT_ID and HUBSPOT_OAUTH_CLIENT_SECRET to any non-empty values.
 * A production build refuses a custom base URL unless HUBSPOT_API_ALLOW_CUSTOM=1.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const PORT = Number(process.env.FAKE_HUBSPOT_PORT ?? 4797);
const TOKEN = "fake-hubspot-token";
const REFRESH = "fake-hubspot-refresh";
const PORTAL = "424242";

const companies = [
  { id: "101", properties: { name: "Nordlicht GmbH", domain: "nordlicht.example", website: "https://nordlicht.example", hs_lastmodifieddate: "2026-12-01T10:00:00.000Z" } },
  { id: "102", properties: { name: "Hafenwerk AG", domain: "hafenwerk.example", website: "https://hafenwerk.example", hs_lastmodifieddate: "2026-12-02T10:00:00.000Z" } },
];
const contacts = [
  { id: "201", properties: { firstname: "Mara", lastname: "Klein", email: "mara@nordlicht.example", hs_lastmodifieddate: "2026-12-01T10:00:00.000Z" }, company: "101" },
  { id: "202", properties: { firstname: "Jonas", lastname: "Berg", email: "jonas@hafenwerk.example", hs_lastmodifieddate: "2026-12-02T10:00:00.000Z" }, company: "102" },
];
const deals = [
  { id: "301", properties: { dealname: "Retainer Nordlicht", pipeline: "default", dealstage: "appointmentscheduled", amount: "4800", hs_lastmodifieddate: "2026-12-01T10:00:00.000Z" }, company: "101" },
  { id: "302", properties: { dealname: "Website Hafenwerk", pipeline: "default", dealstage: "qualifiedtobuy", amount: "12000", hs_lastmodifieddate: "2026-12-03T10:00:00.000Z" }, company: "102" },
];
const pipelines = [
  {
    id: "default",
    label: "Vertrieb",
    stages: [
      { id: "appointmentscheduled", label: "Termin" },
      { id: "qualifiedtobuy", label: "Angebot" },
    ],
  },
];

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function authorized(req: IncomingMessage): boolean {
  return req.headers.authorization === `Bearer ${TOKEN}`;
}

function page(url: URL, rows: unknown[]) {
  const after = url.searchParams.get("after");
  const start = after ? Number(after) : 0;
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 100), 1), 100);
  const slice = rows.slice(start, start + limit);
  const next = start + limit < rows.length ? String(start + limit) : null;
  return { results: slice, paging: next ? { next: { after: next } } : undefined };
}

function withAssoc(row: { id: string; properties: Record<string, string>; company?: string }, associations: string[]) {
  if (!associations.includes("companies") || !row.company) return { id: row.id, properties: row.properties };
  return { id: row.id, properties: row.properties, associations: { companies: { results: [{ id: row.company }] } } };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  if (req.method === "GET" && url.pathname === "/oauth/authorize") {
    const redirect = url.searchParams.get("redirect_uri");
    const state = url.searchParams.get("state") ?? "";
    if (!redirect) return send(res, 400, { error: "redirect_uri required" });
    const next = new URL(redirect);
    next.searchParams.set("code", "fake-hubspot-code");
    next.searchParams.set("state", state);
    res.writeHead(302, { Location: next.toString() });
    res.end();
    return;
  }

  if (req.method === "POST" && url.pathname === "/oauth/2026-03/token") {
    const body = new URLSearchParams(await readBody(req));
    const grant = body.get("grant_type");
    if (grant === "authorization_code" && body.get("code") === "fake-hubspot-code") {
      return send(res, 200, { access_token: TOKEN, refresh_token: REFRESH, expires_in: 1800, hub_id: Number(PORTAL) });
    }
    if (grant === "refresh_token" && body.get("refresh_token") === REFRESH) {
      return send(res, 200, { access_token: TOKEN, refresh_token: REFRESH, expires_in: 1800, hub_id: Number(PORTAL) });
    }
    return send(res, 400, { error: "invalid_grant" });
  }

  if (req.method === "POST" && url.pathname === "/oauth/2026-03/token/introspect") {
    const body = new URLSearchParams(await readBody(req));
    const token = body.get("token");
    if (token !== TOKEN && token !== REFRESH) return send(res, 200, { active: false });
    return send(res, 200, { active: true, hub_id: Number(PORTAL), hub_domain: "fake.hubspot.local", scopes: ["oauth"], user: "dev@example.com" });
  }

  if (req.method === "POST" && url.pathname === "/oauth/2026-03/token/revoke") {
    await readBody(req);
    return send(res, 200, {});
  }

  if (req.method === "GET" && url.pathname === "/account-info/v3/details") {
    if (!authorized(req)) return send(res, 401, { message: "unauthorized" });
    return send(res, 200, { portalId: Number(PORTAL), accountName: "Fake HubSpot", uiDomain: "app.hubspot.com" });
  }

  if (!authorized(req)) return send(res, 401, { message: "unauthorized" });

  const list = url.pathname.match(/^\/crm\/v3\/objects\/(companies|contacts|deals)$/);
  if (req.method === "GET" && list) {
    const associations = (url.searchParams.get("associations") ?? "").split(",").filter(Boolean);
    const source = list[1] === "companies" ? companies : list[1] === "contacts" ? contacts : deals;
    const rows = source.map((row) => withAssoc(row as { id: string; properties: Record<string, string>; company?: string }, associations));
    return send(res, 200, page(url, rows));
  }

  const search = url.pathname.match(/^\/crm\/v3\/objects\/(companies|contacts|deals)\/search$/);
  if (req.method === "POST" && search) {
    const body = JSON.parse((await readBody(req)) || "{}") as { after?: string; limit?: number; filterGroups?: { filters?: { value?: string }[] }[] };
    const since = Number(body.filterGroups?.[0]?.filters?.[0]?.value ?? 0);
    const source = search[1] === "companies" ? companies : search[1] === "contacts" ? contacts : deals;
    const filtered = source.filter((row) => Date.parse(row.properties.hs_lastmodifieddate) >= since);
    const fakeUrl = new URL(url);
    if (body.after) fakeUrl.searchParams.set("after", body.after);
    fakeUrl.searchParams.set("limit", String(body.limit ?? 100));
    return send(res, 200, page(fakeUrl, filtered.map((row) => ({ id: row.id, properties: row.properties }))));
  }

  const assoc = url.pathname.match(/^\/crm\/v4\/associations\/(contacts|deals)\/companies\/batch\/read$/);
  if (req.method === "POST" && assoc) {
    const body = JSON.parse((await readBody(req)) || "{}") as { inputs?: { id?: string }[] };
    const source = assoc[1] === "contacts" ? contacts : deals;
    const byId = new Map(source.map((row) => [row.id, row.company]));
    return send(res, 200, {
      results: (body.inputs ?? []).map((input) => ({
        from: { id: input.id },
        to: byId.get(String(input.id ?? "")) ? [{ toObjectId: byId.get(String(input.id ?? "")) }] : [],
      })),
    });
  }

  if (req.method === "GET" && url.pathname === "/crm/v3/pipelines/deals") {
    return send(res, 200, { results: pipelines });
  }

  send(res, 404, { message: "Not found" });
}

createServer((req, res) => {
  void handle(req, res).catch(() => send(res, 500, { message: "fake hubspot failed" }));
}).listen(PORT, () => {
  console.log(`Fake HubSpot on http://localhost:${PORT}`);
});
