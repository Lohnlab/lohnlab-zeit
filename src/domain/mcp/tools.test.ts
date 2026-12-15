import { describe, expect, it } from "vitest";
import { ROUTES } from "../harvest-api/routes";
import { MCP_PER_PAGE, TOOL_DEFS, toolDef, toolName, toolRequest, toolsFor } from "./tools";

// The MCP tools are generated from the /api/v2 route table: one per supported endpoint.

describe("MCP tools", () => {
  it("has one tool with a unique name for each supported endpoint, and none for the others", () => {
    const supported = ROUTES.filter((r) => r.support !== "not_supported");
    expect(TOOL_DEFS.length).toBe(supported.length);
    const names = TOOL_DEFS.map((d) => d.tool.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z_]{2,63}$/);
    expect(names).toContain("list_time_entries");
    expect(names).toContain("create_time_entry");
    expect(names).toContain("create_client");
    for (const absent of ["empty_list", "empty_report", "not_found", "unsupported_write", "forbidden_cost"]) expect(names).not.toContain(absent);
  });

  it("names tools from handlers", () => {
    expect(toolName("createClientHandler")).toBe("create_client");
    expect(toolName("listProjectTaskAssignments")).toBe("list_project_task_assignments");
  });

  it("describes each input and marks reads, writes and deletes", () => {
    for (const { tool, route, pathParams } of TOOL_DEFS) {
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.annotations.readOnlyHint).toBe(route.method === "GET");
      expect(tool.annotations.destructiveHint).toBe(route.method === "DELETE");
      for (const p of pathParams) expect(tool.inputSchema.required).toContain(p);
      for (const schema of Object.values(tool.inputSchema.properties)) expect(typeof schema.description).toBe("string");
    }
    const create = toolDef("create_time_entry")!.tool;
    expect(create.inputSchema.required).toEqual(["project_id", "task_id", "spent_date"]);
    expect(create.inputSchema.properties.hours.type).toBe("number");
  });

  it("shows a token only the tools its scopes allow", () => {
    const read = toolsFor(["reports:read"]);
    expect(read.length).toBeGreaterThan(10);
    expect(read.every((t) => t.annotations.readOnlyHint)).toBe(true);
    const time = toolsFor(["reports:read", "time:write"]).map((t) => t.name);
    expect(time).toContain("create_time_entry");
    expect(time).not.toContain("create_client");
    expect(toolsFor([])).toEqual([]);
    expect(toolsFor(["usage:write"])).toEqual([]);
  });

  it("builds the request of a read: path ids, query values and a page size", () => {
    const r = toolRequest(toolDef("list_time_entries")!, { client_id: 12, from: "2026-11-01", to: "2026-11-30" });
    expect(r).toEqual({
      ok: true,
      request: { method: "GET", path: "/api/v2/time_entries", query: [["client_id", "12"], ["from", "2026-11-01"], ["to", "2026-11-30"], ["per_page", String(MCP_PER_PAGE)]], body: null },
    });
    const paged = toolRequest(toolDef("list_time_entries")!, { per_page: 500, page: 2 });
    expect(paged.ok && paged.request.query).toEqual([["page", "2"], ["per_page", "500"]]);
    const one = toolRequest(toolDef("get_time_entry")!, { time_entry_id: "7" });
    expect(one.ok && one.request.path).toBe("/api/v2/time_entries/7");
  });

  it("builds the request of a write: body values, and the id in the path", () => {
    const created = toolRequest(toolDef("create_time_entry")!, { project_id: 3, task_id: 4, spent_date: "2026-12-01", hours: 1.5, notes: "Report" });
    expect(created).toEqual({
      ok: true,
      request: { method: "POST", path: "/api/v2/time_entries", query: [], body: { project_id: 3, task_id: 4, spent_date: "2026-12-01", hours: 1.5, notes: "Report" } },
    });
    const updated = toolRequest(toolDef("update_time_entry")!, { time_entry_id: 9, notes: "" });
    expect(updated.ok && updated.request).toEqual({ method: "PATCH", path: "/api/v2/time_entries/9", query: [], body: { notes: "" } });
    const deleted = toolRequest(toolDef("delete_time_entry")!, { time_entry_id: 9 });
    expect(deleted.ok && deleted.request).toEqual({ method: "DELETE", path: "/api/v2/time_entries/9", query: [], body: null });
  });

  it("refuses a missing or bad id, an unknown argument and arguments that are not an object", () => {
    for (const args of [{}, { time_entry_id: 0 }, { time_entry_id: "../users" }, { time_entry_id: 1.5 }]) {
      expect(toolRequest(toolDef("get_time_entry")!, args).ok).toBe(false);
    }
    const unknown = toolRequest(toolDef("list_clients")!, { name: "x" });
    expect(unknown.ok ? "" : unknown.error).toContain("Unknown argument: name");
    expect(toolRequest(toolDef("list_clients")!, [1]).ok).toBe(false);
    expect(toolRequest(toolDef("list_clients")!, undefined).ok).toBe(true);
  });
});
