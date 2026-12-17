import { scopeAllowed } from "@/server/usage/tokens";

// What the Connect an AI assistant screen offers: the assistants it writes setup text for, the
// access levels, and the token name that marks a token as a connection.

export type Role = "owner" | "admin" | "manager" | "member";

export const ASSISTANTS = [
  { id: "claude", name: "Claude (Connector mit Anmeldung)" },
  { id: "claude-code", name: "Claude Code" },
  { id: "claude-desktop", name: "Claude Desktop-App" },
  { id: "cursor", name: "Cursor" },
  { id: "vscode", name: "VS Code" },
  { id: "other", name: "Anderer Assistent" },
] as const;
export type AssistantId = (typeof ASSISTANTS)[number]["id"];

export const ACCESS = [
  { id: "read", label: "Nur lesen" },
  { id: "time", label: "Lesen und Zeit erfassen" },
  { id: "all", label: "Alles lesen und ändern, was ich darf" },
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

const SUFFIX = " Verbindung";
const LEGACY_SUFFIX = " connection";

export function connectionName(assistant: AssistantId): string {
  const a = ASSISTANTS.find((x) => x.id === assistant);
  return `${a && a.id !== "other" ? a.name : "KI-Assistent"}${SUFFIX}`;
}

export function isConnection(tokenName: string): boolean {
  return tokenName.endsWith(SUFFIX) || tokenName.endsWith(LEGACY_SUFFIX);
}

/** What a connection's scopes let it do, in the words of the access levels. */
export function accessLabel(scopes: string[]): string {
  const writes = scopes.filter((s) => WRITES.includes(s));
  const base = writes.length === 0 ? "Nur lesen" : writes.length === 1 && writes[0] === "time:write" ? "Lesen und Zeit erfassen" : "Lesen und ändern";
  return scopes.includes("rates:read") ? `${base}, mit Sätzen` : base;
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
      "Öffne in Claude „Customize“, dann „Connectors“ (claude.ai/customize/connectors).",
      "Klicke auf „+ Add“, dann „Add custom connector“.",
      "Füge die Serveradresse unten ein und klicke auf „Continue“.",
      "Unter „Sign-in method“ wähle „OAuth“, dann „Automatic registration (DCR)“.",
      "Klicke auf „Add“, dann „Connect“. LohnLab Zeit öffnet sich: wähle den Zugriff und klicke auf „Allow“.",
    ],
    organization: [
      "Ein Inhaber öffnet „Organization settings“, dann „Connectors“, und klickt auf „Add“.",
      "Fahr über „Custom“, wähle „Web“, füge die Serveradresse unten ein und klicke auf „Continue“.",
      "Wähle „OAuth“, dann „Automatic registration (DCR)“, und klicke auf „Add“.",
      "Jede Person öffnet „Connectors“ in Claude, klickt dort auf „Connect“ und erlaubt den Zugriff hier. Jede Verbindung hat den Zugriff dieser Person.",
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
        step: "Führe dies in einem Terminal aus.",
        text: `claude mcp add --transport http --scope user time-tracker ${url} --header "Authorization: ${header}"`,
        copyLabel: "Befehl kopieren",
      };
    case "claude-desktop":
      return {
        step: "Öffne in Claude „Settings“, „Developer“, „Edit Config“. Füge dies in die Datei ein und starte Claude neu. Auf dem Computer wird Node.js benötigt.",
        text: json({ mcpServers: { "time-tracker": { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: header } } } }),
        copyLabel: "Einstellungen kopieren",
      };
    case "cursor":
      return {
        step: "Füge dies in ~/.cursor/mcp.json ein.",
        text: json({ mcpServers: { "time-tracker": { url, headers: { Authorization: header } } } }),
        copyLabel: "Einstellungen kopieren",
      };
    case "vscode":
      return {
        step: "Füge dies in .vscode/mcp.json ein, oder führe „MCP: Open User Configuration“ aus.",
        text: json({ servers: { "time-tracker": { type: "http", url, headers: { Authorization: header } } } }),
        copyLabel: "Einstellungen kopieren",
      };
    default:
      return {
        step: "Füge einen Remote-MCP-Server (HTTP) mit dieser Adresse und diesem Header hinzu.",
        text: `URL: ${url}\nHeader: Authorization: ${header}`,
        copyLabel: "Adresse und Header kopieren",
      };
  }
}
