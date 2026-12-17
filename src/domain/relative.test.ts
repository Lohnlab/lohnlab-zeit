import { describe, expect, it } from "vitest";
import { longDate, relativeDay } from "./relative";

describe("relativeDay", () => {
  const today = "2026-11-30";
  it("writes recent days, weeks, months and years", () => {
    expect(relativeDay("2026-11-30", today)).toBe("Heute");
    expect(relativeDay("2026-11-29", today)).toBe("Gestern");
    expect(relativeDay("2026-11-27", today)).toBe("vor 3 Tagen");
    expect(relativeDay("2026-11-09", today)).toBe("vor 3 Wochen");
    expect(relativeDay("2026-06-30", today)).toBe("vor 5 Monaten");
    expect(relativeDay("2023-11-01", today)).toBe("vor 3 Jahren");
    expect(relativeDay("2026-12-03", today)).toBe("In 3 Tagen");
  });
  it("writes the exact date in words", () => {
    expect(longDate("2026-11-30")).toBe("Montag, 30. November 2026");
  });
});
