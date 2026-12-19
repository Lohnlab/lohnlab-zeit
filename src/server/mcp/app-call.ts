import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Renewal } from "@/domain/contracts";
import { appToolDef, appToolArgs, type AppToolDef } from "@/domain/mcp/app-tools";
import { TIME_GROUP_BYS, type TimeGroupBy } from "@/domain/reports/time";
import { runAsApiCaller } from "@/lib/api-caller/store";
import { monthStart, isId } from "@/server/act";
import { loadBillingGrid, setProjectBilling } from "@/server/billings";
import { endContract, renewContract, saveContract, type ContractInput } from "@/server/contracts";
import { loadGroups } from "@/server/group-data";
import {
  archiveProjectGroup,
  createProjectGroup,
  createTaskGroup,
  deleteTaskGroup,
  renameTaskGroup,
  setClientParent,
  updateProjectGroup,
} from "@/server/groups";
import { loadGermanPublicHolidays } from "@/server/public-holidays";
import { readHolidayPrefs } from "@/server/holiday-calendar";
import { addHoliday } from "@/server/holidays";
import { readModules } from "@/server/invoicing/context";
import {
  createClientFromHubSpot,
  createProjectFromHubSpot,
  linkClientToHubSpot,
  linkProjectToHubSpot,
  listHubSpotPipelines,
  loadHubSpotPage,
  searchHubSpot,
} from "@/server/hubspot/actions";
import { resolveCache } from "@/server/hubspot/query";
import { dismissNotice } from "@/server/notices/actions";
import { loadInbox } from "@/server/notices/inbox";
import {
  addRetainerTerms,
  changeProjectType,
  createProject,
  updateRetainerTerms,
  type ProjectType,
  type TermsInput,
} from "@/server/projects";
import { loadRetainersReport } from "@/server/reports/retainers";
import { loadTimeReport } from "@/server/reports/time";
import { loadRetainerTerms, saveRetainerTerms } from "@/server/retainer-terms";
import { closeMonth, reopenMonth, updateWorkspace } from "@/server/workspace";
import type { Identity } from "../harvest-api/admit";
import { accessTokenFor, clientFor } from "../harvest-api/session";

// Runs one app MCP tool as the token's person (same runAsApiCaller path as /api/v2 writes).

type ActionResult = { ok: true; [k: string]: unknown } | { ok: false; error: string };

/** Some actions end with next/cache refresh(), which throws outside a Server Action after the write. */
async function act<T extends ActionResult>(fn: () => Promise<T>): Promise<T | { ok: true; refreshed: true }> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof Error && /refresh can only be called from within a Server Action/.test(error.message)) {
      return { ok: true, refreshed: true };
    }
    throw error;
  }
}

type Kind = "client" | "project" | "user";

async function resolveRef(
  db: SupabaseClient,
  workspaceId: string,
  kind: Kind,
  value: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (isId(value)) return { ok: true, id: value };
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n < 1) return { ok: false, error: `That ${kind} id is not valid.` };
  const { data } = await db
    .from("api_ids")
    .select("ref")
    .eq("workspace_id", workspaceId)
    .eq("kind", kind)
    .eq("int_id", n)
    .maybeSingle();
  if (!data?.ref) return { ok: false, error: `That ${kind} was not found.` };
  return { ok: true, id: data.ref as string };
}

async function resolveIds(
  db: SupabaseClient,
  workspaceId: string,
  kind: Kind,
  values: unknown,
): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  if (values === undefined || values === null) return { ok: true, ids: [] };
  if (!Array.isArray(values)) return { ok: false, error: `Expected a list of ${kind} ids.` };
  const ids: string[] = [];
  for (const v of values) {
    const r = await resolveRef(db, workspaceId, kind, v);
    if (!r.ok) return r;
    ids.push(r.id);
  }
  return { ok: true, ids };
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : v === null || v === undefined ? fallback : String(v);
}

function bool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function contractInput(input: Record<string, unknown>): ContractInput {
  const owner = input.owner_member_id;
  return {
    startsOn: str(input.starts_on),
    endsOn: str(input.ends_on),
    renewal: str(input.renewal) as Renewal,
    renewalTermMonths: str(input.renewal_term_months),
    noticeDays: str(input.notice_days),
    ownerMemberId: owner === null || owner === undefined || owner === "" ? null : str(owner),
    notes: str(input.notes),
    documentUrl: str(input.document_url),
  };
}

function termsInput(input: Record<string, unknown>): TermsInput {
  return {
    startMonth: str(input.start_month),
    monthlyHours: str(input.monthly_hours),
    monthlyFee: str(input.monthly_fee),
    rolloverMonths: typeof input.rollover_months === "number" ? input.rollover_months : Number(input.rollover_months ?? 0),
  };
}

function monthArg(value: unknown): string {
  const m = monthStart(str(value));
  return m ?? str(value);
}

async function handle(
  slug: string,
  workspaceId: string,
  memberId: string,
  role: string,
  def: AppToolDef,
  input: Record<string, unknown>,
  db: SupabaseClient,
): Promise<ActionResult> {
  switch (def.name) {
    case "create_retainer_project": {
      const client = await resolveRef(db, workspaceId, "client", input.client_id);
      if (!client.ok) return client;
      const terms = termsInput(input);
      return act(() =>
        createProject(slug, {
          type: "retainer",
          clientId: client.id,
          name: str(input.name),
          openToAll: bool(input.open_to_all),
          terms,
        }),
      );
    }
    case "list_retainer_terms":
      return loadRetainerTerms(slug);
    case "add_retainer_terms": {
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      return act(() => addRetainerTerms(slug, project.id, termsInput(input)));
    }
    case "update_retainer_terms": {
      if (isId(input.terms_id)) {
        const terms = termsInput(input);
        if (!Number.isInteger(terms.rolloverMonths)) return { ok: false, error: "rollover_months is required with terms_id." };
        return act(() => updateRetainerTerms(slug, str(input.terms_id), terms));
      }
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      return act(() =>
        saveRetainerTerms(slug, project.id, {
          monthlyHours: str(input.monthly_hours),
          monthlyFee: str(input.monthly_fee),
          startMonth: str(input.start_month),
        }),
      );
    }
    case "list_contracts": {
      let q = db
        .from("project_contracts")
        .select(
          "id, project_id, starts_on, ends_on, renewal, renewal_term_months, notice_days, owner_member_id, notes, document_url, renewed_from, created_at",
        )
        .eq("workspace_id", workspaceId)
        .order("starts_on", { ascending: false });
      if (input.project_id !== undefined && input.project_id !== null && input.project_id !== "") {
        const project = await resolveRef(db, workspaceId, "project", input.project_id);
        if (!project.ok) return project;
        q = q.eq("project_id", project.id);
      }
      const { data, error } = await q.limit(500);
      if (error) return { ok: false, error: error.message };
      return { ok: true, contracts: data ?? [] };
    }
    case "create_contract": {
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      let owner: string | null = null;
      if (input.owner_member_id !== undefined && input.owner_member_id !== null && input.owner_member_id !== "") {
        const m = await resolveRef(db, workspaceId, "user", input.owner_member_id);
        if (!m.ok) return m;
        owner = m.id;
      }
      return act(() => saveContract(slug, project.id, { ...contractInput(input), ownerMemberId: owner }));
    }
    case "renew_contract": {
      if (!isId(input.contract_id)) return { ok: false, error: "contract_id must be a UUID." };
      let owner: string | null = null;
      if (input.owner_member_id !== undefined && input.owner_member_id !== null && input.owner_member_id !== "") {
        const m = await resolveRef(db, workspaceId, "user", input.owner_member_id);
        if (!m.ok) return m;
        owner = m.id;
      }
      return act(() => renewContract(slug, str(input.contract_id), { ...contractInput(input), ownerMemberId: owner }));
    }
    case "end_contract": {
      if (!isId(input.contract_id)) return { ok: false, error: "contract_id must be a UUID." };
      return act(() => endContract(slug, str(input.contract_id), str(input.ends_on)));
    }
    case "list_closed_months": {
      const { data, error } = await db
        .from("month_locks")
        .select("month, locked_at, locked_by")
        .eq("workspace_id", workspaceId)
        .order("month", { ascending: false });
      if (error) return { ok: false, error: error.message };
      return {
        ok: true,
        months: (data ?? []).map((r) => ({
          month: String(r.month).slice(0, 10),
          locked_at: r.locked_at,
          locked_by: r.locked_by,
        })),
      };
    }
    case "close_month":
      return act(() => closeMonth(slug, monthArg(input.month)));
    case "reopen_month":
      return act(() => reopenMonth(slug, monthArg(input.month)));
    case "report_retainers": {
      const groups = Array.isArray(input.project_group_ids) ? (input.project_group_ids as string[]) : [];
      if (!groups.every(isId)) return { ok: false, error: "project_group_ids must be UUIDs." };
      return loadRetainersReport(slug, monthArg(input.month), groups);
    }
    case "report_hours": {
      const groupBy = (str(input.group_by, "client") || "client") as TimeGroupBy;
      if (!TIME_GROUP_BYS.includes(groupBy) || groupBy === "asana_task") {
        return { ok: false, error: "group_by must be client, project, task, task_group or person." };
      }
      let thenBy: TimeGroupBy | null = null;
      if (input.then_by !== undefined && input.then_by !== null && input.then_by !== "") {
        thenBy = str(input.then_by) as TimeGroupBy;
        if (!TIME_GROUP_BYS.includes(thenBy) || thenBy === "asana_task") {
          return { ok: false, error: "then_by must be client, project, task, task_group or person." };
        }
      }
      const clients = await resolveIds(db, workspaceId, "client", input.client_ids);
      if (!clients.ok) return clients;
      const projects = await resolveIds(db, workspaceId, "project", input.project_ids);
      if (!projects.ok) return projects;
      const members = await resolveIds(db, workspaceId, "user", input.member_ids);
      if (!members.ok) return members;
      return loadTimeReport(slug, {
        filter: {
          from: str(input.from),
          to: str(input.to),
          ...(clients.ids.length ? { clientIds: clients.ids } : {}),
          ...(projects.ids.length ? { projectIds: projects.ids } : {}),
          ...(members.ids.length ? { memberIds: members.ids } : {}),
          ...(typeof input.billable === "boolean" ? { billable: input.billable } : {}),
        },
        groupBy,
        thenBy,
      });
    }
    case "list_project_billings":
      return loadBillingGrid(slug);
    case "upsert_project_billing": {
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      const month = monthArg(input.month);
      const amount = input.amount_cents;
      if (amount !== null && (!Number.isSafeInteger(amount as number) || (amount as number) < 0)) {
        return { ok: false, error: "amount_cents must be a non-negative integer or null." };
      }
      return act(() =>
        setProjectBilling(slug, {
          projectId: project.id,
          month,
          amountCents: amount === null ? null : Number(amount),
          ...(input.note !== undefined ? { note: str(input.note) } : {}),
        }),
      );
    }
    case "change_project_type": {
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      return act(() => changeProjectType(slug, project.id, str(input.type) as ProjectType));
    }
    case "list_project_groups": {
      const groups = await loadGroups(db, workspaceId);
      return { ok: true, project_groups: groups.projectGroups };
    }
    case "create_project_group": {
      let projectIds: string[] | undefined;
      if (input.project_ids !== undefined) {
        const resolved = await resolveIds(db, workspaceId, "project", input.project_ids);
        if (!resolved.ok) return resolved;
        projectIds = resolved.ids;
      }
      return act(() =>
        createProjectGroup(slug, {
          name: str(input.name),
          ...(typeof input.color === "number" ? { color: input.color } : {}),
          ...(projectIds ? { projectIds } : {}),
        }),
      );
    }
    case "update_project_group": {
      if (!isId(input.group_id)) return { ok: false, error: "group_id must be a UUID." };
      return act(() => updateProjectGroup(slug, str(input.group_id), { name: str(input.name), color: Number(input.color) }));
    }
    case "delete_project_group": {
      if (!isId(input.group_id)) return { ok: false, error: "group_id must be a UUID." };
      return act(() => archiveProjectGroup(slug, str(input.group_id), true));
    }
    case "list_task_groups": {
      const groups = await loadGroups(db, workspaceId);
      return { ok: true, task_groups: groups.taskGroups, client_parents: groups.clientParents };
    }
    case "create_task_group": {
      const kind = str(input.kind) as "client_work" | "internal" | "time_off";
      return act(() => createTaskGroup(slug, { name: str(input.name), kind }));
    }
    case "update_task_group": {
      if (!isId(input.group_id)) return { ok: false, error: "group_id must be a UUID." };
      return act(() => renameTaskGroup(slug, str(input.group_id), str(input.name)));
    }
    case "delete_task_group": {
      if (!isId(input.group_id)) return { ok: false, error: "group_id must be a UUID." };
      return act(() => deleteTaskGroup(slug, str(input.group_id)));
    }
    case "set_client_parent": {
      const client = await resolveRef(db, workspaceId, "client", input.client_id);
      if (!client.ok) return client;
      let parentId: string | null = null;
      if (input.parent_id !== undefined && input.parent_id !== null && input.parent_id !== "") {
        const parent = await resolveRef(db, workspaceId, "client", input.parent_id);
        if (!parent.ok) return parent;
        parentId = parent.id;
      }
      return act(() => setClientParent(slug, client.id, parentId));
    }
    case "list_holidays": {
      const { data, error } = await db
        .from("workspace_holidays")
        .select("holiday_on, name")
        .eq("workspace_id", workspaceId)
        .order("holiday_on");
      if (error) return { ok: false, error: error.message };
      const custom = (data ?? []).map((h) => ({ date: String(h.holiday_on).slice(0, 10), name: String(h.name), kind: "custom" as const }));
      const prefs = await readHolidayPrefs(db, workspaceId);
      const year = new Date().getUTCFullYear();
      const statutory = prefs.enabled
        ? await loadGermanPublicHolidays(prefs.region, `${year}-01-01`, `${year + 2}-12-31`)
        : null;
      const byDate = new Map<string, { date: string; name: string; kind: "statutory" | "custom" }>();
      for (const holiday of statutory?.holidays ?? []) byDate.set(holiday.date, { ...holiday, kind: "statutory" });
      for (const holiday of custom) byDate.set(holiday.date, holiday);
      return {
        ok: true,
        publicHolidays: { enabled: prefs.enabled, region: prefs.region, source: statutory?.source ?? null },
        holidays: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
      };
    }
    case "add_holiday":
      return act(() => addHoliday(slug, str(input.date), str(input.name)));
    case "add_statutory_holidays": {
      const year = typeof input.year === "number" ? input.year : Number(input.year);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) return { ok: false, error: "Choose a year." };
      const prefs = await readHolidayPrefs(db, workspaceId);
      const loaded = await loadGermanPublicHolidays(prefs.region, `${year}-01-01`, `${year}-12-31`);
      return {
        ok: true,
        added: 0,
        automatic: true,
        enabled: prefs.enabled,
        region: prefs.region,
        source: loaded.source,
        holidays: loaded.holidays,
        note: "German statutory holidays already appear in the calendar. They are not stored as custom holidays. Hide them in Settings, or add a day with add_holiday.",
      };
    }
    case "get_workspace_settings": {
      const [{ data, error }, modules] = await Promise.all([
        db
          .from("workspaces")
          .select("name, slug, timezone, week_starts_on, notes_required, billable_target_pct")
          .eq("id", workspaceId)
          .maybeSingle(),
        readModules(db, workspaceId),
      ]);
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: false, error: "Workspace not found." };
      return { ok: true, settings: { ...data, modules } };
    }
    case "update_workspace_settings": {
      const { data, error } = await db
        .from("workspaces")
        .select("name, timezone, week_starts_on, notes_required, billable_target_pct")
        .eq("id", workspaceId)
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: false, error: "Workspace not found." };
      if (input.timezone === undefined && input.notes_required === undefined && input.billable_target_pct === undefined) {
        return { ok: false, error: "Pass timezone, notes_required and/or billable_target_pct." };
      }
      return act(() =>
        updateWorkspace(slug, {
          name: data.name as string,
          timezone: input.timezone !== undefined ? str(input.timezone) : (data.timezone as string),
          weekStartsOn: Number(data.week_starts_on),
          notesRequired: input.notes_required !== undefined ? bool(input.notes_required) : data.notes_required === true,
          billableTargetPct:
            input.billable_target_pct !== undefined ? str(input.billable_target_pct) : String(data.billable_target_pct ?? "0"),
        }),
      );
    }
    case "list_notice_settings": {
      const { data, error } = await db
        .from("workspaces")
        .select(
          "notice_deadline_days, notice_end_days, notice_on_expiry, notice_on_renewal, notice_managers, notice_budget_email, notice_team_id",
        )
        .eq("id", workspaceId)
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!data) return { ok: false, error: "Workspace not found." };
      return { ok: true, notice_settings: data };
    }
    case "list_notices": {
      const inbox = await loadInbox(db, workspaceId, memberId, role);
      return { ok: true, ...inbox };
    }
    case "dismiss_notice": {
      if (!isId(input.notice_id)) return { ok: false, error: "notice_id must be a UUID." };
      return act(() => dismissNotice(slug, str(input.notice_id)));
    }
    case "hubspot_status": {
      const page = await loadHubSpotPage(slug);
      if (!page.ok) return page;
      return {
        ok: true,
        connected: page.status.connected,
        companies: page.status.companies,
        contacts: page.status.contacts,
        deals: page.status.deals,
        needs_reconnect: page.status.needsReconnect,
      };
    }
    case "search_hubspot":
      return searchHubSpot(slug, str(input.query));
    case "list_hubspot_pipelines":
      return listHubSpotPipelines(slug);
    case "resolve_hubspot": {
      const kind = str(input.kind);
      const hubspotId = str(input.hubspot_id);
      if (!["company", "contact", "deal"].includes(kind) || !/^[0-9]{1,20}$/.test(hubspotId)) {
        return { ok: false, error: "kind must be company, contact or deal, and hubspot_id a HubSpot id." };
      }
      const hit = await resolveCache(db, workspaceId, kind as "company" | "contact" | "deal", hubspotId);
      if (!hit) return { ok: false, error: "That HubSpot record is not in the cache. An admin can read HubSpot again." };
      return {
        ok: true,
        kind: hit.kind,
        hubspot_id: hit.id,
        name: hit.name,
        client_id: hit.clientId,
        project_id: hit.projectId,
        url: hit.url,
        linked: Boolean(hit.clientId || hit.projectId),
      };
    }
    case "create_client_from_hubspot":
      return act(() => createClientFromHubSpot(slug, str(input.company_id)));
    case "create_project_from_hubspot": {
      const type = str(input.type) as ProjectType;
      if (!["retainer", "fixed_fee", "hourly", "internal", "time_off"].includes(type)) {
        return { ok: false, error: "type must be retainer, fixed_fee, hourly, internal or time_off." };
      }
      return act(() =>
        createProjectFromHubSpot(slug, str(input.deal_id), {
          type,
          name: str(input.name) || undefined,
          openToAll: bool(input.open_to_all),
          ...(type === "retainer" ? { terms: termsInput(input) } : {}),
          ...(type === "fixed_fee" || type === "hourly" ? { fee: str(input.fee), budgetHours: str(input.budget_hours) } : {}),
        }),
      );
    }
    case "link_client_to_hubspot": {
      const client = await resolveRef(db, workspaceId, "client", input.client_id);
      if (!client.ok) return client;
      return act(() => linkClientToHubSpot(slug, client.id, str(input.company_id)));
    }
    case "link_project_to_hubspot": {
      const project = await resolveRef(db, workspaceId, "project", input.project_id);
      if (!project.ok) return project;
      return act(() => linkProjectToHubSpot(slug, project.id, str(input.deal_id)));
    }
    default:
      return { ok: false, error: `Unknown app tool: ${def.name}` };
  }
}

export type AppCallResult = { ok: true; text: string } | { ok: false; error: string };

/**
 * Runs an app tool for the token's person. Creates the same Supabase session as /api/v2 so
 * server actions and RLS apply unchanged.
 */
export async function runAppTool(id: Identity, name: string, args: unknown): Promise<AppCallResult> {
  const def = appToolDef(name);
  if (!def) return { ok: false, error: `Unknown tool: ${name}` };
  if (!id.scopes.includes(def.scope)) {
    return {
      ok: false,
      error: `This connection does not have the ${def.scope} scope. Create a connection with it under Konnektoren in the menu.`,
    };
  }
  const built = appToolArgs(def, args);
  if (!built.ok) return built;

  const access = await accessTokenFor(id.token_id, id.user_id);
  const db = clientFor(access);
  const { data: company, error } = await db.rpc("hv_company", { p_ws: id.workspace_id });
  const ws = (Array.isArray(company) ? company[0] : null) as { name: string; timezone: string } | null;
  if (error || !ws) return { ok: false, error: "The token is not valid or was revoked." };

  const session = {
    userId: id.user_id,
    email: "",
    accountDeletionDueAt: null,
    memberships: [
      {
        workspaceId: id.workspace_id,
        slug: id.slug,
        name: ws.name,
        memberId: id.member_id,
        role: id.role,
        logoUrl: null,
        avatarUrl: null,
      },
    ],
  };

  const result = await runAsApiCaller({ session, supabase: db }, () =>
    handle(id.slug, id.workspace_id, id.member_id, id.role, def, built.input, db),
  );

  if (!result.ok) return { ok: false, error: result.error };
  const { ok: _ok, ...rest } = result;
  const payload = Object.keys(rest).length === 0 ? { ok: true } : rest;
  return { ok: true, text: JSON.stringify(payload) };
}
