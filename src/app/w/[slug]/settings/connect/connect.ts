import { scopeAllowed } from "@/server/usage/tokens";

// What the Connect an AI assistant screen offers: the assistants it writes setup text for, the
// access levels, and the token name that marks a token as a connection.

export type Role = "owner" | "admin" | "manager" | "member";

export const ASSISTANTS = [
  { id: "claude", name: "Claude (connector with sign-in)" },
  { id: "claude-code", name: "Claude Code" },
  { id: "claude-desktop", name: "Claude desktop app" },
  { id: "cursor", name: "Cursor" },
  { id: "vscode", name: "VS Code" },
  { id: "other", name: "Another assistant" },
] as const;
export type AssistantId = (typeof ASSISTANTS)[number]["id"];

export const ACCESS = [
  { id: "read", label: "Read only" },
  { id: "time", label: "Read, and log time" },
  { id: "all", label: "Read and change everything I can" },
] as const;
export type AccessId = (typeof ACCESS)[number]["id"];

const WRITES = ["time:write", "projects:write", "clients:write", "people:write"];

/** The scopes of an access level for a role. "all" is each write scope the role may hold. */
export function scopesFor(access: AccessId, role: Role, rates: boolean): string[] {
  const scopes = ["reports:read"];
  if (rates) scopes.push("rates:read");
  if (access === "time") scopes.push("time:write");
  if (access === "all") scopes.push(...WRITES.filter((s) => scopeAllowed(role, s)));
  return scopes;
}

/** The access levels a role is offered: a member's "all" is the same as "time", so it is left out. */
export function accessFor(role: Role): (typeof ACCESS)[number][] {
  return ACCESS.filter((a) => a.id !== "all" || scopesFor("all", role, false).length > 2);
}

const SUFFIX = " connection";

export function connectionName(assistant: AssistantId): string {
  const a = ASSISTANTS.find((x) => x.id === assistant);
  return `${a && a.id !== "other" ? a.name : "AI assistant"}${SUFFIX}`;
}

export function isConnection(tokenName: string): boolean {
  return tokenName.endsWith(SUFFIX);
}

/** What a connection's scopes let it do, in the words of the access levels. */
export function accessLabel(scopes: string[]): string {
  const writes = scopes.filter((s) => WRITES.includes(s));
  const base = writes.length === 0 ? "Read only" : writes.length === 1 && writes[0] === "time:write" ? "Read, and log time" : "Read and change";
  return scopes.includes("rates:read") ? `${base}, with rates` : base;
}

/**
 * The steps for an assistant that signs the person in and takes no token, or null for one that
 * is set up with a token. Claude's steps use the names on its screens (its help page "Getting
 * started with custom connectors using remote MCP", read 2026-12-15).
 */
export function signInSteps(assistant: AssistantId): { you: string[]; organization: string[] } | null {
  if (assistant !== "claude") return null;
  return {
    you: [
      "In Claude, open Customize, then Connectors (claude.ai/customize/connectors).",
      "Click + Add, then Add custom connector.",
      "Paste the server address below and click Continue.",
      "Under Sign-in method choose OAuth, then Automatic registration (DCR).",
      "Click Add, then Connect. The time tracker opens: choose the access and click Allow.",
    ],
    organization: [
      "An owner opens Organization settings, then Connectors, and clicks Add.",
      "Hover over Custom, select Web, paste the server address below and click Continue.",
      "Choose OAuth, then Automatic registration (DCR), and click Add.",
      "Each person opens Connectors in Claude, clicks Connect on it, and allows it here. Each connection has that person's access.",
    ],
  };
}

export type Setup = { step: string; text: string; copyLabel: string };

/** The setup text for an assistant: where it goes, and the command or settings with the token in it. */
export function setupFor(assistant: AssistantId, url: string, token: string): Setup {
  const header = `Bearer ${token}`;
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  switch (assistant) {
    case "claude-code":
      return {
        step: "Run this in a terminal.",
        text: `claude mcp add --transport http --scope user time-tracker ${url} --header "Authorization: ${header}"`,
        copyLabel: "Copy the command",
      };
    case "claude-desktop":
      return {
        step: "In Claude, open Settings, Developer, Edit Config. Add this to the file, then restart Claude. It needs Node.js on the computer.",
        text: json({ mcpServers: { "time-tracker": { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: header } } } }),
        copyLabel: "Copy the settings",
      };
    case "cursor":
      return {
        step: "Add this to ~/.cursor/mcp.json.",
        text: json({ mcpServers: { "time-tracker": { url, headers: { Authorization: header } } } }),
        copyLabel: "Copy the settings",
      };
    case "vscode":
      return {
        step: "Add this to .vscode/mcp.json, or run MCP: Open User Configuration.",
        text: json({ servers: { "time-tracker": { type: "http", url, headers: { Authorization: header } } } }),
        copyLabel: "Copy the settings",
      };
    default:
      return {
        step: "Add a remote MCP server (HTTP) with this address and header.",
        text: `URL: ${url}\nHeader: Authorization: ${header}`,
        copyLabel: "Copy the address and header",
      };
  }
}
