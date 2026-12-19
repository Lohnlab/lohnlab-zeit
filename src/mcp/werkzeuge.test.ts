import { describe, expect, it } from "vitest";
import { MCP_VERBINDEN_WERKZEUG_IDS, verbindungsName, werkzeugAusVerbindungsname, werkzeugFuerVerbindung } from "./werkzeuge";

describe("MCP-Werkzeuge", () => {
  it("listet die Werkzeuge alphabetisch und Anderes zuletzt", () => {
    expect(MCP_VERBINDEN_WERKZEUG_IDS.at(-1)).toBe("other");
    expect(MCP_VERBINDEN_WERKZEUG_IDS.slice(0, -1)).toEqual(["chatgpt", "claude", "code", "cursor", "gemini", "langdock", "muse"]);
  });

  it("erkennt bekannte Rückadressen und lässt fremde Namen ohne Logo", () => {
    expect(werkzeugFuerVerbindung("Anything", "https://claude.ai/api/mcp/auth_callback")).toBe("claude");
    expect(werkzeugFuerVerbindung("Claude Code", "http://127.0.0.1:19876/callback")).toBe("code");
    expect(werkzeugFuerVerbindung("ChatGPT", "https://chatgpt.com/connector_platform_oauth_redirect")).toBe("chatgpt");
    expect(werkzeugFuerVerbindung("Langdock", "https://app.langdock.com/integrations/oauth/callback")).toBe("langdock");
    expect(werkzeugFuerVerbindung("ChatGPT", "https://claude.ai.boese.example/cb")).toBe("other");
    expect(werkzeugFuerVerbindung("Cursor", "cursor://anysphere.cursor-mcp/oauth/callback")).toBe("cursor");
  });

  it("ordnet Verbindungsnamen den Logos zu", () => {
    expect(werkzeugAusVerbindungsname("Claude Verbindung")).toBe("claude");
    expect(werkzeugAusVerbindungsname("Claude Code Verbindung")).toBe("code");
    expect(werkzeugAusVerbindungsname("Cursor Verbindung")).toBe("cursor");
    expect(verbindungsName("other")).toBe("KI-Assistent Verbindung");
  });
});
