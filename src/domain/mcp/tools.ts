// The MCP server's tools (docs/setup/MCP.md), generated from the /api/v2 route table
// (src/domain/harvest-api/routes.ts): one tool for each endpoint the app supports, with the
// endpoint's path, query and body parameters as the tool's input. A tool call runs the endpoint
// itself, so a tool reads and writes exactly what the endpoint does, with the same scopes, roles,
// row-level security, rate limits and audit log.

import { appToolsFor } from "./app-tools";
import { ROUTES, type Param, type Route } from "../harvest-api/routes";

export type JsonSchema = {
  type: "object";
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties: false;
};

export type McpTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: false };
};

export type ToolDef = { tool: McpTool; route: Route; pathParams: string[] };

/** Records per page when a tool call names none. The API's own default, 2000, is too many for a model to read. */
export const MCP_PER_PAGE = 100;

/** "createClientHandler" and "createClient" both name the tool create_client. */
export function toolName(handler: string): string {
  return handler
    .replace(/Handler$/, "")
    .replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
    .replace(/^_/, "");
}

function schemaOf(param: Param): Record<string, unknown> {
  const text = param.name === "per_page" ? `Records per page, 1 to 2000. Default ${MCP_PER_PAGE} from this server.` : param.text;
  switch (param.type) {
    case "integer":
      return { type: "integer", description: text };
    case "number":
      return { type: "number", description: text };
    case "boolean":
      return { type: "boolean", description: text };
    case "integer[]":
      return { type: "array", items: { type: "integer" }, description: text };
    case "string[]":
      return { type: "array", items: { type: "string" }, description: text };
    case "object":
      return { type: "object", description: text };
    case "date":
      return { type: "string", description: `${text} Format: YYYY-MM-DD.` };
    case "datetime":
      return { type: "string", description: `${text} Format: ISO 8601.` };
    default:
      return { type: "string", description: text };
  }
}

function idText(name: string): string {
  return `The ${name.replace(/_id$/, "").replace(/_/g, " ")}'s id, an integer from a list or an earlier result.`;
}

function toDef(route: Route): ToolDef {
  const pathParams = [...route.path.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
  const properties: JsonSchema["properties"] = {};
  const required: string[] = [];
  for (const name of pathParams) {
    properties[name] = { type: "integer", description: idText(name) };
    required.push(name);
  }
  for (const param of [...(route.query ?? []), ...(route.body ?? [])]) {
    // A name in the path is the record the call is about; the same name in the body is not offered.
    if (pathParams.includes(param.name)) continue;
    properties[param.name] = schemaOf(param);
    if (param.required) required.push(param.name);
  }
  const read = route.method === "GET";
  const description = [`${route.summary}.`, ...(route.notes ?? []), `Needs the ${route.scope} scope.`].join(" ");
  return {
    route,
    pathParams,
    tool: {
      name: toolName(route.handler),
      title: route.summary,
      description,
      inputSchema: { type: "object", properties, ...(required.length > 0 ? { required } : {}), additionalProperties: false },
      annotations: {
        title: route.summary,
        readOnlyHint: read,
        destructiveHint: route.method === "DELETE",
        idempotentHint: read || route.method === "DELETE",
        openWorldHint: false,
      },
    },
  };
}

/** One tool per endpoint the app supports, in the route table's order. */
export const TOOL_DEFS: ToolDef[] = ROUTES.filter((route) => route.support !== "not_supported").map(toDef);

const BY_NAME = new Map(TOOL_DEFS.map((d) => [d.tool.name, d]));

export function toolDef(name: string): ToolDef | null {
  return BY_NAME.get(name) ?? null;
}

/** The tools a token with these scopes can call. A token without a tool's scope is not shown the tool. */
export function toolsFor(scopes: readonly string[]): McpTool[] {
  return [...TOOL_DEFS.filter((d) => scopes.includes(d.route.scope)).map((d) => d.tool), ...appToolsFor(scopes)];
}

export type ToolRequest = { method: Route["method"]; path: string; query: [string, string][]; body: Record<string, unknown> | null };

/**
 * The /api/v2 request for a tool call: path parameters into the path, the route's query
 * parameters into the query string and its body parameters into a JSON body. An argument the tool
 * does not list, or a path id that is not a positive integer, is refused with a sentence the
 * model can act on.
 */
export function toolRequest(def: ToolDef, args: unknown): { ok: true; request: ToolRequest } | { ok: false; error: string } {
  if (args !== undefined && args !== null && (typeof args !== "object" || Array.isArray(args))) return { ok: false, error: "The arguments must be an object." };
  const input = { ...((args ?? {}) as Record<string, unknown>) };
  let path = def.route.path;
  for (const name of def.pathParams) {
    const value = input[name];
    const n = typeof value === "number" ? value : typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(n) || n < 1) return { ok: false, error: `${name} is required and must be a positive integer.` };
    path = path.replace(`{${name}}`, String(n));
    delete input[name];
  }
  const query: [string, string][] = [];
  for (const param of def.route.query ?? []) {
    const value = input[param.name];
    delete input[param.name];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "object") return { ok: false, error: `${param.name} must be a single value.` };
    query.push([param.name, String(value)]);
  }
  if ((def.route.query ?? []).some((p) => p.name === "per_page") && !query.some(([k]) => k === "per_page")) query.push(["per_page", String(MCP_PER_PAGE)]);
  let body: Record<string, unknown> | null = null;
  if (def.route.method === "POST" || def.route.method === "PATCH") {
    body = {};
    for (const param of def.route.body ?? []) {
      if (def.pathParams.includes(param.name)) continue;
      if (input[param.name] !== undefined) body[param.name] = input[param.name];
      delete input[param.name];
    }
  }
  const unknown = Object.keys(input);
  if (unknown.length > 0) return { ok: false, error: `Unknown argument: ${unknown.join(", ")}. This tool takes: ${Object.keys(def.tool.inputSchema.properties).join(", ") || "no arguments"}.` };
  return { ok: true, request: { method: def.route.method, path: `/api${path}`, query, body } };
}
