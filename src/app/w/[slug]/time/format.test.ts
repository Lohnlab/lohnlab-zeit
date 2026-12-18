import { describe, expect, it } from "vitest";
import { rangeTitle, rangeTitleCompact } from "./format";

describe("rangeTitle", () => {
  it("names the month once when both days share it", () => {
    expect(rangeTitle(["2026-12-14", "2026-12-20"])).toBe("14. - 20. Dezember 2026");
  });

  it("keeps one year when only the month changes", () => {
    expect(rangeTitle(["2026-11-30", "2026-12-06"])).toBe("30. November bis 6. Dezember 2026");
  });

  it("names both years when the week crosses into the next one", () => {
    expect(rangeTitle(["2026-12-08", "2027-01-02"])).toBe("8. Dezember 2026 bis 2. Januar 2027");
  });

  it("writes the month as a number in the short form", () => {
    expect(rangeTitleCompact(["2026-12-14", "2026-12-20"])).toBe("14. - 20.12.2026");
    expect(rangeTitleCompact(["2026-11-30", "2026-12-06"])).toBe("30.11. bis 6.12.2026");
    expect(rangeTitleCompact(["2026-12-08", "2027-01-02"])).toBe("8.12.2026 bis 2.1.2027");
  });
});
