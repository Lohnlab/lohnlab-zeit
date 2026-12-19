// App MCP tools beyond the Harvest /api/v2 surface (docs/setup/MCP.md): retainers, contracts,
// month locks, billing grid, groups, holidays, workspace settings and notices. Each tool calls
// the same server actions the app screens use. Reads need reports:read; writes need projects:write
// (role checks inside the actions still apply).

import type { JsonSchema, McpTool } from "./tools";

export type AppToolScope = "reports:read" | "projects:write";

export type AppParam = {
  name: string;
  type: "string" | "integer" | "number" | "boolean" | "string[]" | "integer[]" | "object";
  text: string;
  required?: boolean;
  /** When true, null counts as a value (for example amount_cents null clears a billing cell). */
  nullable?: boolean;
};

export type AppToolDef = {
  name: string;
  title: string;
  description: string;
  scope: AppToolScope;
  readOnly: boolean;
  destructive?: boolean;
  params: AppParam[];
};

function schemaOf(param: AppParam): Record<string, unknown> {
  switch (param.type) {
    case "integer":
      return { type: "integer", description: param.text };
    case "number":
      return { type: "number", description: param.text };
    case "boolean":
      return { type: "boolean", description: param.text };
    case "integer[]":
      return { type: "array", items: { type: "integer" }, description: param.text };
    case "string[]":
      return { type: "array", items: { type: "string" }, description: param.text };
    case "object":
      return { type: "object", description: param.text };
    default:
      return { type: "string", description: param.text };
  }
}

function toTool(def: AppToolDef): McpTool {
  const properties: JsonSchema["properties"] = {};
  const required: string[] = [];
  for (const param of def.params) {
    properties[param.name] = schemaOf(param);
    if (param.required) required.push(param.name);
  }
  return {
    name: def.name,
    title: def.title,
    description: `${def.description} Needs the ${def.scope} scope.`,
    inputSchema: { type: "object", properties, ...(required.length > 0 ? { required } : {}), additionalProperties: false },
    annotations: {
      title: def.title,
      readOnlyHint: def.readOnly,
      destructiveHint: def.destructive === true,
      idempotentHint: def.readOnly || def.destructive === true,
      openWorldHint: false,
    },
  };
}

const id = (name: string, what: string, required = true): AppParam => ({
  name,
  type: "string",
  text: `The ${what}'s id: a UUID from the app, or a positive integer id from a Harvest list tool (list_projects, list_clients, list_users).`,
  required,
});

/** The app tools, in a stable order for tools/list. */
export const APP_TOOL_DEFS: AppToolDef[] = [
  // P1 retainers / terms
  {
    name: "create_retainer_project",
    title: "Create a retainer project",
    description: "Creates a retainer project for a client, with its first monthly terms.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("client_id", "client"),
      { name: "name", type: "string", text: "Project name.", required: true },
      { name: "open_to_all", type: "boolean", text: "True when every member may log time. Default false." },
      { name: "start_month", type: "string", text: "First month of the terms, YYYY-MM or YYYY-MM-01.", required: true },
      { name: "monthly_hours", type: "string", text: "Monthly hours, such as 40 or 7.5.", required: true },
      { name: "monthly_fee", type: "string", text: "Monthly fee in euros, or empty for none." },
      { name: "rollover_months", type: "integer", text: "Unused hours that roll over: 0 to 3. Default 0." },
    ],
  },
  {
    name: "list_retainer_terms",
    title: "List retainer terms",
    description: "Lists each retainer's current monthly hours, fee, start month and rollover.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "add_retainer_terms",
    title: "Add retainer terms",
    description: "Adds a new terms period for a retainer project.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("project_id", "project"),
      { name: "start_month", type: "string", text: "First month of the terms, YYYY-MM or YYYY-MM-01.", required: true },
      { name: "monthly_hours", type: "string", text: "Monthly hours.", required: true },
      { name: "monthly_fee", type: "string", text: "Monthly fee in euros, or empty for none." },
      { name: "rollover_months", type: "integer", text: "Unused hours that roll over: 0 to 3. Default 0." },
    ],
  },
  {
    name: "update_retainer_terms",
    title: "Update retainer terms",
    description: "Updates a retainer terms row when the project has only one terms period, or saves the latest row via project_id.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "terms_id", type: "string", text: "Terms row id (UUID). Use with start_month, monthly_hours, monthly_fee and rollover_months." },
      id("project_id", "project", false),
      { name: "start_month", type: "string", text: "Start month YYYY-MM or YYYY-MM-01.", required: true },
      { name: "monthly_hours", type: "string", text: "Monthly hours.", required: true },
      { name: "monthly_fee", type: "string", text: "Monthly fee in euros, or empty for none." },
      { name: "rollover_months", type: "integer", text: "Unused hours that roll over: 0 to 3. Required with terms_id." },
    ],
  },
  // P1 contracts
  {
    name: "list_contracts",
    title: "List contracts",
    description: "Lists contracts for a project, or every contract in the workspace when project_id is omitted.",
    scope: "reports:read",
    readOnly: true,
    params: [id("project_id", "project", false)],
  },
  {
    name: "create_contract",
    title: "Create a contract",
    description: "Adds a contract to a project.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("project_id", "project"),
      { name: "starts_on", type: "string", text: "Start date YYYY-MM-DD.", required: true },
      { name: "ends_on", type: "string", text: "End date YYYY-MM-DD, or empty for open-ended." },
      { name: "renewal", type: "string", text: "How it renews: auto, manual or none.", required: true },
      { name: "renewal_term_months", type: "string", text: "For auto renewal: term length in months, 1 to 120." },
      { name: "notice_days", type: "string", text: "Notice period in days, 0 to 730.", required: true },
      { name: "owner_member_id", type: "string", text: "Responsible person's member id (UUID or Harvest user id), or null." },
      { name: "notes", type: "string", text: "Notes, up to 4000 characters." },
      { name: "document_url", type: "string", text: "https:// link to the agreement." },
    ],
  },
  {
    name: "renew_contract",
    title: "Renew a contract",
    description: "Creates a follow-on contract from an existing one.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "contract_id", type: "string", text: "The contract to renew (UUID).", required: true },
      { name: "starts_on", type: "string", text: "Start date YYYY-MM-DD.", required: true },
      { name: "ends_on", type: "string", text: "End date YYYY-MM-DD, or empty for open-ended." },
      { name: "renewal", type: "string", text: "How it renews: auto, manual or none.", required: true },
      { name: "renewal_term_months", type: "string", text: "For auto renewal: term length in months." },
      { name: "notice_days", type: "string", text: "Notice period in days.", required: true },
      { name: "owner_member_id", type: "string", text: "Responsible person's member id, or null." },
      { name: "notes", type: "string", text: "Notes." },
      { name: "document_url", type: "string", text: "https:// link to the agreement." },
    ],
  },
  {
    name: "end_contract",
    title: "End a contract",
    description: "Sets a contract's end date.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "contract_id", type: "string", text: "The contract id (UUID).", required: true },
      { name: "ends_on", type: "string", text: "End date YYYY-MM-DD.", required: true },
    ],
  },
  // P1 month + reports
  {
    name: "list_closed_months",
    title: "List closed months",
    description: "Lists months that are locked for time edits.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "close_month",
    title: "Close a month",
    description: "Locks a month so entries in it cannot be created, edited or deleted. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [{ name: "month", type: "string", text: "Month as YYYY-MM or YYYY-MM-01.", required: true }],
  },
  {
    name: "reopen_month",
    title: "Reopen a month",
    description: "Removes the lock on a closed month. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [{ name: "month", type: "string", text: "Month as YYYY-MM or YYYY-MM-01.", required: true }],
  },
  {
    name: "report_retainers",
    title: "Retainers report",
    description: "The retainers report for one month: hours, fee, rollover, billed amount and status.",
    scope: "reports:read",
    readOnly: true,
    params: [
      { name: "month", type: "string", text: "Month as YYYY-MM or YYYY-MM-01.", required: true },
      { name: "project_group_ids", type: "string[]", text: "Optional project group UUIDs to narrow the report." },
    ],
  },
  {
    name: "report_hours",
    title: "Hours report",
    description: "The time report for a date range, grouped by client, project, task, task_group or person.",
    scope: "reports:read",
    readOnly: true,
    params: [
      { name: "from", type: "string", text: "First date YYYY-MM-DD.", required: true },
      { name: "to", type: "string", text: "Last date YYYY-MM-DD.", required: true },
      { name: "group_by", type: "string", text: "Group by: client, project, task, task_group or person. Default client." },
      { name: "then_by", type: "string", text: "Optional second group: client, project, task, task_group or person." },
      { name: "client_ids", type: "string[]", text: "Optional client ids (UUID or Harvest integer as string)." },
      { name: "project_ids", type: "string[]", text: "Optional project ids." },
      { name: "member_ids", type: "string[]", text: "Optional member ids." },
      { name: "billable", type: "boolean", text: "True for billable only, false for non-billable only." },
    ],
  },
  // P1 billing grid
  {
    name: "list_project_billings",
    title: "List project billings",
    description: "The billing grid: billed amounts per project per month. Owner and admin.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "upsert_project_billing",
    title: "Set a project billing",
    description: "Sets or clears one project's billed amount for one month. Owner and admin. amount_cents null clears it.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("project_id", "project"),
      { name: "month", type: "string", text: "Month as YYYY-MM-01 (or YYYY-MM).", required: true },
      { name: "amount_cents", type: "integer", text: "Amount in whole cents, or null to clear.", required: true, nullable: true },
      { name: "note", type: "string", text: "Optional note, up to 500 characters." },
    ],
  },
  // P2 structure
  {
    name: "change_project_type",
    title: "Change project type",
    description: "Changes a project between retainer, fixed_fee, hourly, internal and time_off.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("project_id", "project"),
      { name: "type", type: "string", text: "retainer, fixed_fee, hourly, internal or time_off.", required: true },
    ],
  },
  {
    name: "list_project_groups",
    title: "List project groups",
    description: "Lists project groups with their project ids.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "create_project_group",
    title: "Create a project group",
    description: "Creates a project group. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "name", type: "string", text: "Group name.", required: true },
      { name: "color", type: "integer", text: "Color index." },
      { name: "project_ids", type: "string[]", text: "Optional project ids to put in the group." },
    ],
  },
  {
    name: "update_project_group",
    title: "Update a project group",
    description: "Renames a project group and sets its color. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "group_id", type: "string", text: "Project group id (UUID).", required: true },
      { name: "name", type: "string", text: "Group name.", required: true },
      { name: "color", type: "integer", text: "Color index.", required: true },
    ],
  },
  {
    name: "delete_project_group",
    title: "Archive a project group",
    description: "Archives a project group. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    destructive: true,
    params: [{ name: "group_id", type: "string", text: "Project group id (UUID).", required: true }],
  },
  {
    name: "list_task_groups",
    title: "List task groups",
    description: "Lists task groups with their task ids.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "create_task_group",
    title: "Create a task group",
    description: "Creates a task group. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "name", type: "string", text: "Group name.", required: true },
      { name: "kind", type: "string", text: "client_work, internal or time_off.", required: true },
    ],
  },
  {
    name: "update_task_group",
    title: "Rename a task group",
    description: "Renames a task group. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "group_id", type: "string", text: "Task group id (UUID).", required: true },
      { name: "name", type: "string", text: "Group name.", required: true },
    ],
  },
  {
    name: "delete_task_group",
    title: "Delete a task group",
    description: "Deletes a task group. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    destructive: true,
    params: [{ name: "group_id", type: "string", text: "Task group id (UUID).", required: true }],
  },
  {
    name: "set_client_parent",
    title: "Set client parent",
    description: "Sets or clears a client's parent client. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("client_id", "client"),
      { name: "parent_id", type: "string", text: "Parent client id, or null to clear." },
    ],
  },
  {
    name: "list_holidays",
    title: "List holidays",
    description: "Lists company holidays, including German statutory holidays for this year and the next two when the workspace shows them.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "add_holiday",
    title: "Add a holiday",
    description: "Adds one company holiday. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "date", type: "string", text: "Date YYYY-MM-DD.", required: true },
      { name: "name", type: "string", text: "Holiday name.", required: true },
    ],
  },
  {
    name: "add_statutory_holidays",
    title: "Add statutory holidays",
    description: "Lists German statutory holidays for a year in the workspace's nationwide or state setting. They already appear in the calendar and are not copied in as custom holidays. Owner and admin.",
    scope: "projects:write",
    readOnly: false,
    params: [{ name: "year", type: "integer", text: "Calendar year, such as 2026.", required: true }],
  },
  // P2 settings + notices
  {
    name: "get_workspace_settings",
    title: "Get workspace settings",
    description: "Reads workspace name, timezone, week start, notes required, billable target and module flags.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "update_workspace_settings",
    title: "Update workspace settings",
    description: "Updates timezone and notes required, and optionally the billable target percent. Owner and admin. Name and week start stay as they are.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "timezone", type: "string", text: "IANA time zone, such as Europe/Berlin." },
      { name: "notes_required", type: "boolean", text: "True when time entries must have notes." },
      { name: "billable_target_pct", type: "string", text: "Billable target from 0 to 100." },
    ],
  },
  {
    name: "list_notice_settings",
    title: "List notice settings",
    description: "Reads which contract milestones create notices and who receives them.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "list_notices",
    title: "List notices",
    description: "Lists the caller's open notices (inbox).",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "dismiss_notice",
    title: "Dismiss a notice",
    description: "Dismisses one notice from the caller's inbox.",
    scope: "projects:write",
    readOnly: false,
    params: [{ name: "notice_id", type: "string", text: "Notice id (UUID).", required: true }],
  },
  {
    name: "hubspot_status",
    title: "HubSpot status",
    description: "Whether this workspace has HubSpot connected, and how many cached companies, contacts and deals it has. Does not return tokens.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "search_hubspot",
    title: "Search HubSpot",
    description: "Searches the workspace HubSpot cache by company, domain, contact or deal. Returns linked client and project ids when they exist, plus the HubSpot URL.",
    scope: "reports:read",
    readOnly: true,
    params: [{ name: "query", type: "string", text: "Company, domain, contact, email or deal name.", required: true }],
  },
  {
    name: "list_hubspot_pipelines",
    title: "List HubSpot pipelines",
    description: "Lists cached HubSpot deal pipelines and their stages.",
    scope: "reports:read",
    readOnly: true,
    params: [],
  },
  {
    name: "resolve_hubspot",
    title: "Resolve a HubSpot record",
    description: "Looks up one cached HubSpot company, contact or deal and returns the linked client or project, or says the link is missing, plus the HubSpot URL.",
    scope: "reports:read",
    readOnly: true,
    params: [
      { name: "kind", type: "string", text: "company, contact or deal.", required: true },
      { name: "hubspot_id", type: "string", text: "The HubSpot record id.", required: true },
    ],
  },
  {
    name: "create_client_from_hubspot",
    title: "Create a client from HubSpot",
    description: "Creates a client from a cached HubSpot company, or returns the client already linked to it. Name and website come from the cache. Does not write to HubSpot.",
    scope: "projects:write",
    readOnly: false,
    params: [{ name: "company_id", type: "string", text: "HubSpot company id from search_hubspot.", required: true }],
  },
  {
    name: "create_project_from_hubspot",
    title: "Create a project from HubSpot",
    description: "Creates a project from a cached HubSpot deal, creating and linking the deal's company as a client when needed. Type is required. A retainer also needs start_month and monthly_hours.",
    scope: "projects:write",
    readOnly: false,
    params: [
      { name: "deal_id", type: "string", text: "HubSpot deal id from search_hubspot.", required: true },
      { name: "type", type: "string", text: "retainer, fixed_fee, hourly, internal or time_off.", required: true },
      { name: "name", type: "string", text: "Project name. Leave out to use the deal name." },
      { name: "open_to_all", type: "boolean", text: "True when every member may log time. Default false." },
      { name: "start_month", type: "string", text: "Retainer only. First month, YYYY-MM." },
      { name: "monthly_hours", type: "string", text: "Retainer only. Monthly hours." },
      { name: "monthly_fee", type: "string", text: "Retainer only. Monthly fee in euros." },
      { name: "rollover_months", type: "integer", text: "Retainer only. 0 to 3." },
      { name: "fee", type: "string", text: "Fixed fee or hourly only." },
      { name: "budget_hours", type: "string", text: "Fixed fee or hourly only." },
    ],
  },
  {
    name: "link_client_to_hubspot",
    title: "Link a client to HubSpot",
    description: "Links an existing client to a HubSpot company.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("client_id", "client"),
      { name: "company_id", type: "string", text: "HubSpot company id.", required: true },
    ],
  },
  {
    name: "link_project_to_hubspot",
    title: "Link a project to HubSpot",
    description: "Links an existing project to a HubSpot deal.",
    scope: "projects:write",
    readOnly: false,
    params: [
      id("project_id", "project"),
      { name: "deal_id", type: "string", text: "HubSpot deal id.", required: true },
    ],
  },
];

const BY_NAME = new Map(APP_TOOL_DEFS.map((d) => [d.name, d]));

export function appToolDef(name: string): AppToolDef | null {
  return BY_NAME.get(name) ?? null;
}

export function appToolsFor(scopes: readonly string[]): McpTool[] {
  return APP_TOOL_DEFS.filter((d) => scopes.includes(d.scope)).map(toTool);
}

/**
 * Checks tool arguments against the def: required present, no unknown keys. Values are not
 * type-coerced here; the handler validates them.
 */
export function appToolArgs(def: AppToolDef, args: unknown): { ok: true; input: Record<string, unknown> } | { ok: false; error: string } {
  if (args !== undefined && args !== null && (typeof args !== "object" || Array.isArray(args))) {
    return { ok: false, error: "The arguments must be an object." };
  }
  const input = { ...((args ?? {}) as Record<string, unknown>) };
  const allowed = new Set(def.params.map((p) => p.name));
  const unknown = Object.keys(input).filter((k) => !allowed.has(k));
  if (unknown.length > 0) {
    return {
      ok: false,
      error: `Unknown argument: ${unknown.join(", ")}. This tool takes: ${def.params.map((p) => p.name).join(", ") || "no arguments"}.`,
    };
  }
  for (const param of def.params) {
    if (!param.required) continue;
    const v = input[param.name];
    if (param.nullable && (v === null || v !== undefined)) {
      if (v === undefined) return { ok: false, error: `${param.name} is required.` };
      continue;
    }
    if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
      return { ok: false, error: `${param.name} is required.` };
    }
  }
  return { ok: true, input };
}
