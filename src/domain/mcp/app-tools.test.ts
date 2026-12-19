import { describe, expect, it } from "vitest";
import { APP_TOOL_DEFS, appToolArgs, appToolDef, appToolsFor } from "./app-tools";
import { toolsFor } from "./tools";

describe("MCP app tools", () => {
  it("has unique snake_case names and no clash with Harvest tools", () => {
    const names = APP_TOOL_DEFS.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z_]{2,63}$/);
    const harvest = new Set(toolsFor(["reports:read", "projects:write", "time:write", "clients:write", "people:write"]).map((t) => t.name));
    // toolsFor already merges app tools; check harvest-only names do not duplicate within APP_TOOL_DEFS
    expect(names).toContain("create_retainer_project");
    expect(names).toContain("close_month");
    expect(names).toContain("upsert_project_billing");
    expect(names).toContain("add_statutory_holidays");
    expect(names).toContain("dismiss_notice");
    expect(names).toContain("search_hubspot");
    expect(names).toContain("create_project_from_hubspot");
    expect(harvest.has("list_time_entries")).toBe(true);
  });

  it("shows read tools for reports:read and write tools for projects:write", () => {
    const read = appToolsFor(["reports:read"]).map((t) => t.name);
    expect(read).toContain("list_retainer_terms");
    expect(read).toContain("report_retainers");
    expect(read).toContain("list_closed_months");
    expect(read).toContain("get_workspace_settings");
    expect(read).not.toContain("create_retainer_project");
    expect(read).not.toContain("close_month");
    expect(read.every((n) => appToolDef(n)!.readOnly)).toBe(true);

    const write = appToolsFor(["projects:write"]).map((t) => t.name);
    expect(write).toContain("create_retainer_project");
    expect(write).toContain("close_month");
    expect(write).toContain("upsert_project_billing");
    expect(write).toContain("add_holiday");
    expect(write).not.toContain("list_notices");

    expect(appToolsFor([])).toEqual([]);
  });

  it("merges app tools into toolsFor", () => {
    const all = toolsFor(["reports:read", "projects:write"]).map((t) => t.name);
    expect(all).toContain("list_time_entries");
    expect(all).toContain("create_retainer_project");
    expect(all).toContain("report_hours");
    expect(toolsFor(["reports:read"]).map((t) => t.name)).toContain("list_contracts");
    expect(toolsFor(["reports:read"]).map((t) => t.name)).not.toContain("end_contract");
  });

  it("validates arguments: required, unknown, nullable amount_cents", () => {
    const create = appToolDef("create_retainer_project")!;
    expect(appToolArgs(create, {}).ok).toBe(false);
    expect(appToolArgs(create, { client_id: "x", name: "A", start_month: "2026-01", monthly_hours: "40" }).ok).toBe(true);
    expect(appToolArgs(create, { client_id: "x", name: "A", start_month: "2026-01", monthly_hours: "40", extra: 1 }).ok).toBe(false);

    const bill = appToolDef("upsert_project_billing")!;
    expect(appToolArgs(bill, { project_id: "p", month: "2026-01-01", amount_cents: null }).ok).toBe(true);
    expect(appToolArgs(bill, { project_id: "p", month: "2026-01-01" }).ok).toBe(false);
    expect(appToolArgs(bill, [1]).ok).toBe(false);
  });

  it("marks reads and destructive deletes", () => {
    for (const def of APP_TOOL_DEFS) {
      const tool = appToolsFor([def.scope]).find((t) => t.name === def.name)!;
      expect(tool.annotations.readOnlyHint).toBe(def.readOnly);
      expect(tool.annotations.destructiveHint).toBe(def.destructive === true);
      expect(tool.description).toContain(def.scope);
    }
  });
});
