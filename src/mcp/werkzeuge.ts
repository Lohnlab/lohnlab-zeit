/** KI-Werkzeuge, mit denen sich LohnLab Zeit per MCP verbinden lässt. */

export const MCP_WERKZEUG_IDS = ["claude", "chatgpt", "gemini", "langdock", "cursor", "code", "muse", "other"] as const;

export type McpWerkzeugId = (typeof MCP_WERKZEUG_IDS)[number];

export type McpWerkzeug = {
  id: McpWerkzeugId;
  name: string;
  /** Logo unter `public/`. Ohne Logo zeigt die Oberfläche ein Lucide-Icon. */
  logo: string | null;
  /** Einfarbig dunkles Logo, das im Dark Mode weiß dargestellt wird. */
  weissImDarkMode: boolean;
};

export const MCP_WERKZEUGE: Record<McpWerkzeugId, McpWerkzeug> = {
  claude: { id: "claude", name: "Claude", logo: "/mcp-logos/claude.png", weissImDarkMode: false },
  chatgpt: { id: "chatgpt", name: "ChatGPT", logo: "/mcp-logos/chatgpt.png", weissImDarkMode: true },
  gemini: { id: "gemini", name: "Gemini", logo: "/mcp-logos/gemini.png", weissImDarkMode: false },
  langdock: { id: "langdock", name: "Langdock", logo: "/mcp-logos/langdock.png", weissImDarkMode: true },
  cursor: { id: "cursor", name: "Cursor", logo: "/mcp-logos/cursor.png", weissImDarkMode: true },
  code: { id: "code", name: "Claude Code", logo: "/mcp-logos/claude.png", weissImDarkMode: false },
  muse: { id: "muse", name: "Muse (Meta)", logo: "/mcp-logos/muse.png", weissImDarkMode: false },
  other: { id: "other", name: "Anderes Werkzeug", logo: null, weissImDarkMode: false },
};

/** Alphabetisch nach Name, "Anderes Werkzeug" zuletzt. */
export const MCP_VERBINDEN_WERKZEUG_IDS: readonly McpWerkzeugId[] = [
  ...MCP_WERKZEUG_IDS.filter((id) => id !== "other").sort((a, b) => MCP_WERKZEUGE[a].name.localeCompare(MCP_WERKZEUGE[b].name, "de")),
  "other",
];

export function isMcpWerkzeugId(value: unknown): value is McpWerkzeugId {
  return typeof value === "string" && (MCP_WERKZEUG_IDS as readonly string[]).includes(value);
}

function ausClientName(name: string): McpWerkzeugId | null {
  const klein = name.toLowerCase();
  if (/claude\s*code/.test(klein)) return "code";
  if (klein.includes("claude")) return "claude";
  if (/chatgpt|openai/.test(klein)) return "chatgpt";
  if (klein.includes("gemini") || klein.includes("google")) return "gemini";
  if (klein.includes("langdock")) return "langdock";
  if (klein.includes("cursor")) return "cursor";
  if (klein.includes("muse") || /\bmeta\b/.test(klein)) return "muse";
  if (klein.includes("vscode") || klein.includes("visual studio")) return "other";
  return null;
}

function hostEndet(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function ausRueckadresse(uri: string): McpWerkzeugId | null {
  try {
    const url = new URL(uri);
    if (url.protocol === "cursor:") return "cursor";
    if (url.protocol === "vscode:" || url.protocol === "vscode-insiders:") return "other";
    const host = url.hostname.toLowerCase();
    if (hostEndet(host, "claude.ai") || hostEndet(host, "anthropic.com")) return "claude";
    if (hostEndet(host, "chatgpt.com") || host === "chat.openai.com") return "chatgpt";
    if (hostEndet(host, "gemini.google.com") || host === "gemini.google.com") return "gemini";
    if (hostEndet(host, "langdock.com")) return "langdock";
    if (hostEndet(host, "cursor.com") || hostEndet(host, "cursor.sh")) return "cursor";
    if (hostEndet(host, "meta.ai") || hostEndet(host, "facebook.com")) return "muse";
    return null;
  } catch {
    return null;
  }
}

function istLokalerRuecksprung(uri: string): boolean {
  try {
    const url = new URL(uri);
    if (url.protocol === "https:") return false;
    if (url.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ordnet eine Verbindung ihrem Werkzeug zu, damit die Oberfläche das passende Logo zeigt.
 * Der Name allein gilt nur bei lokalem Rücksprung. Eine fremde Webadresse bekommt nie
 * das Logo eines anderen Anbieters, nur weil der Client sich so nennt.
 */
export function werkzeugFuerVerbindung(clientName: string, redirectUri?: string | null): McpWerkzeugId {
  if (redirectUri) {
    const ausAdresse = ausRueckadresse(redirectUri);
    if (ausAdresse === "claude" && ausClientName(clientName) === "code") return "code";
    if (ausAdresse) return ausAdresse;
    if (!istLokalerRuecksprung(redirectUri)) return "other";
  }
  return ausClientName(clientName) ?? "other";
}

/** Werkzeug aus dem Verbindungsnamen in der Token-Liste, zum Beispiel "Claude Verbindung". */
export function werkzeugAusVerbindungsname(name: string): McpWerkzeugId {
  return ausClientName(name) ?? "other";
}

export function verbindungsName(werkzeug: McpWerkzeugId): string {
  const name = MCP_WERKZEUGE[werkzeug].name;
  return `${werkzeug === "other" ? "KI-Assistent" : name} Verbindung`;
}
