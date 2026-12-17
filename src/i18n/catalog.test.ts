import { describe, expect, it } from "vitest";
import { GERMAN_CATALOG, GERMAN_MESSAGES, germanScopes } from "./catalog";
import { textKey } from "./text-key";
import { sourceTextMessageKey } from "./source-text";
import { SOURCE_LOCALE } from "./types";

describe("i18n catalog", () => {
  it("uses German as the source locale", () => {
    expect(SOURCE_LOCALE).toBe("de");
  });

  it("exposes keyed namespaces as flat messages", () => {
    expect(GERMAN_MESSAGES["nav.time"]).toBe("Zeit");
    expect(GERMAN_MESSAGES["signin.title"]).toBe("Anmelden");
    expect(GERMAN_MESSAGES["language.cardTitle"]).toBe("Sprache");
  });

  it("builds translation scopes from the catalog", () => {
    const scopes = germanScopes(["nav"]);
    expect(scopes).toHaveLength(1);
    expect(scopes[0].scopeId).toBe("nav");
    expect(scopes[0].entries.some((e) => e.key === "time" && e.text === "Zeit")).toBe(true);
  });

  it("hashes source texts stably for auto keys", () => {
    expect(textKey("Speichern")).toMatch(/^t[0-9a-z]+$/);
    expect(sourceTextMessageKey("Speichern")).toBe(`auto.${textKey("Speichern")}`);
  });

  it("keeps every catalog value as a non-empty string", () => {
    for (const [namespace, entries] of Object.entries(GERMAN_CATALOG)) {
      for (const [key, text] of Object.entries(entries)) {
        expect(typeof text, `${namespace}.${key}`).toBe("string");
        expect(String(text).length, `${namespace}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});
