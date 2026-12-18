import { describe, expect, it } from "vitest";
import { germanPublicHolidays, mergeHolidayLists, parseOpenHolidays } from "./public-holidays";

describe("germanPublicHolidays", () => {
  it("lists the nationwide days for 2026 and 2027", () => {
    expect(germanPublicHolidays(2026, "DE").map((h) => `${h.date} ${h.name}`)).toEqual([
      "2026-01-01 Neujahr",
      "2026-04-03 Karfreitag",
      "2026-04-06 Ostermontag",
      "2026-05-01 Tag der Arbeit",
      "2026-05-14 Christi Himmelfahrt",
      "2026-05-25 Pfingstmontag",
      "2026-10-03 Tag der Deutschen Einheit",
      "2026-12-25 1. Weihnachtsfeiertag",
      "2026-12-26 2. Weihnachtsfeiertag",
    ]);
    expect(germanPublicHolidays(2027, "DE").find((h) => h.name === "Karfreitag")?.date).toBe("2027-03-26");
  });

  it("adds a state's days on top of the nationwide ones", () => {
    const hessen = germanPublicHolidays(2026, "DE-HE").map((h) => h.date);
    expect(hessen).toContain("2026-06-04");
    expect(hessen).toContain("2026-01-01");
    expect(hessen).not.toContain("2026-11-01");

    const sachsen = germanPublicHolidays(2026, "DE-SN");
    expect(sachsen.find((h) => h.name === "Buß- und Bettag")?.date).toBe("2026-11-18");

    const brandenburg = germanPublicHolidays(2026, "DE-BB").map((h) => h.name);
    expect(brandenburg).toContain("Ostersonntag");
    expect(brandenburg).toContain("Pfingstsonntag");

    const bayern = germanPublicHolidays(2026, "DE-BY").map((h) => h.name);
    expect(bayern).toContain("Friedensfest");
    expect(bayern).toContain("Mariä Himmelfahrt");
    expect(bayern).toContain("Heilige Drei Könige");
  });

  it("treats an unknown region as nationwide", () => {
    expect(germanPublicHolidays(2026, "DE-XX")).toEqual(germanPublicHolidays(2026, "DE"));
  });
});

describe("parseOpenHolidays", () => {
  const payload = [
    { type: "Public", startDate: "2026-01-01", endDate: "2026-01-01", nationwide: true, name: [{ language: "DE", text: "Neujahr" }] },
    { type: "Public", startDate: "2026-01-06", endDate: "2026-01-06", nationwide: false, name: [{ language: "DE", text: "Heilige Drei Könige" }] },
    { type: "School", startDate: "2026-02-01", endDate: "2026-02-02", nationwide: true, name: [{ language: "DE", text: "Ferien" }] },
  ];

  it("keeps nationwide public days for DE and drops school holidays", () => {
    expect(parseOpenHolidays(payload, "DE")).toEqual([{ date: "2026-01-01", name: "Neujahr" }]);
  });

  it("keeps every public day for a state response", () => {
    expect(parseOpenHolidays(payload, "DE-BY")?.map((h) => h.name)).toEqual(["Neujahr", "Heilige Drei Könige"]);
  });

  it("rejects a payload that is not a list", () => {
    expect(parseOpenHolidays({ holidays: [] }, "DE")).toBeNull();
  });
});

describe("mergeHolidayLists", () => {
  it("lets a custom holiday replace the statutory name on the same date", () => {
    expect(
      mergeHolidayLists(
        [{ date: "2026-05-01", name: "Tag der Arbeit" }],
        [
          { date: "2026-05-01", name: "Betriebsruhe" },
          { date: "2026-05-04", name: "Brückentag" },
        ],
      ),
    ).toEqual([
      { date: "2026-05-01", name: "Betriebsruhe", kind: "custom" },
      { date: "2026-05-04", name: "Brückentag", kind: "custom" },
    ]);
  });
});
