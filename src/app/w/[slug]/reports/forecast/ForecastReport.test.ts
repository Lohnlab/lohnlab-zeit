import { describe, expect, it } from "vitest";
import { noDecisionSentence } from "./ForecastReport";

describe("Forecast summary with nothing to decide", () => {
  it("speaks for everyone to an owner or admin, and for the manager alone to a manager", () => {
    expect(noDecisionSentence(true)).toBe("Keine Person überschreitet ihre verfügbaren Stunden und kein Retainer wird voraussichtlich über das verbleibende Kontingent hinausgehen.");
    expect(noDecisionSentence(false)).toBe("Du überschreitest deine verfügbaren Stunden nicht, und kein von dir verwalteter Retainer wird voraussichtlich über das verbleibende Kontingent hinausgehen.");
  });
});
