import { describe, expect, it } from "vitest";
import { baueAnleitung, baueCursorDeeplink, keyMoeglich } from "./anleitungen";

const URL = "https://zeit.example.com/api/mcp";

describe("MCP-Anleitungen", () => {
  it("führt jedes Werkzeug über die URL und die Anmeldung", () => {
    for (const werkzeug of ["claude", "chatgpt", "gemini", "langdock", "cursor", "code", "muse", "other"] as const) {
      const a = baueAnleitung({ werkzeug, variante: "cli", serverUrl: URL });
      const text = JSON.stringify(a);
      expect(text).toContain(URL);
      expect(a.schritte.length).toBeGreaterThan(2);
      expect(text).not.toMatch(/[–—]/);
    }
  });

  it("bietet den Key nur als Ausweg, wo die Anmeldung scheitern kann", () => {
    expect(keyMoeglich("claude")).toBe(false);
    expect(keyMoeglich("chatgpt")).toBe(false);
    expect(keyMoeglich("cursor")).toBe(true);
    const mitKey = baueAnleitung({ werkzeug: "cursor", variante: "cli", serverUrl: URL, token: "tt_test" });
    expect(JSON.stringify(mitKey)).toContain("Bearer tt_test");
  });

  it("baut einen Cursor-Link mit der Serveradresse", () => {
    expect(baueCursorDeeplink(URL)).toContain("cursor://anysphere.cursor-deeplink/mcp/install");
    expect(baueCursorDeeplink(URL)).toContain("lohnlab-zeit");
  });
});
