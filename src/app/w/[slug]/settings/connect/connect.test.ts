import { describe, expect, it } from "vitest";
import { accessFor, accessLabel, connectionName, isConnection, scopesFor, setupFor, signInSteps } from "./connect";

const URL = "https://tracker.example.com/api/mcp";
const TOKEN = "tt_" + "a".repeat(43);

describe("Connect an AI assistant", () => {
  it("gives each access level the scopes the role may hold", () => {
    expect(scopesFor("read", "member", false)).toEqual(["reports:read"]);
    expect(scopesFor("time", "member", true)).toEqual(["reports:read", "rates:read", "time:write"]);
    expect(scopesFor("all", "member", false)).toEqual(["reports:read", "time:write"]);
    expect(scopesFor("all", "manager", false)).toEqual(["reports:read", "time:write", "projects:write", "clients:write"]);
    expect(scopesFor("all", "owner", false)).toEqual(["reports:read", "time:write", "projects:write", "clients:write", "people:write"]);
    expect(scopesFor("all", "owner", false)).not.toContain("usage:write");
  });

  it("offers a member two levels and the other roles three", () => {
    expect(accessFor("member").map((a) => a.id)).toEqual(["read", "time"]);
    expect(accessFor("manager").map((a) => a.id)).toEqual(["read", "time", "all"]);
  });

  it("names a connection so the screen can list it", () => {
    expect(connectionName("claude-code")).toBe("Claude Code Verbindung");
    expect(connectionName("other")).toBe("KI-Assistent Verbindung");
    expect(isConnection("Cursor Verbindung")).toBe(true);
    expect(isConnection("Cursor connection")).toBe(true);
    expect(isConnection("Report agent")).toBe(false);
  });

  it("labels a connection's access from its scopes", () => {
    expect(accessLabel(["reports:read"])).toBe("Nur lesen");
    expect(accessLabel(["reports:read", "rates:read", "time:write"])).toBe("Lesen und Zeit erfassen, mit Sätzen");
    expect(accessLabel(["reports:read", "time:write", "clients:write"])).toBe("Lesen und ändern");
  });

  it("writes setup text with the address and the token for each assistant", () => {
    for (const id of ["claude-code", "claude-desktop", "cursor", "vscode", "other"] as const) {
      const s = setupFor(id, URL, TOKEN);
      expect(s.text).toContain(URL);
      expect(s.text).toContain(`Bearer ${TOKEN}`);
      expect(s.step.length).toBeGreaterThan(10);
    }
    expect(setupFor("claude-code", URL, TOKEN).text.startsWith("claude mcp add --transport http")).toBe(true);
    expect(JSON.parse(setupFor("cursor", URL, TOKEN).text).mcpServers["time-tracker"].headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(setupFor("vscode", URL, TOKEN).text).servers["time-tracker"].type).toBe("http");
    expect(JSON.parse(setupFor("claude-desktop", URL, TOKEN).text).mcpServers["time-tracker"].env.AUTH_HEADER).toBe(`Bearer ${TOKEN}`);
  });

  it("gives sign-in steps for Claude's connector and none for an assistant set up with a token", () => {
    const steps = signInSteps("claude");
    expect(steps?.you.join(" ")).toContain("Automatic registration (DCR)");
    expect(steps?.organization[0]).toContain("Organization settings");
    for (const id of ["claude-code", "claude-desktop", "cursor", "vscode", "other"] as const) expect(signInSteps(id)).toBeNull();
  });
});
