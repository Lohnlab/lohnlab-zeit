import { describe, expect, it } from "vitest";
import { availableMinutesWithHolidays, holidayMinutes, holidaysForNotice } from "./holidays";

describe("holidaysForNotice", () => {
  const holidays = {
    "2026-04-03": "Karfreitag",
    "2026-04-06": "Ostermontag",
    "2026-05-01": "Tag der Arbeit",
  };

  it("lists the holidays inside the visible days", () => {
    expect(holidaysForNotice(holidays, ["2026-04-01", "2026-04-03", "2026-04-06"])).toEqual({
      next: false,
      items: [
        { date: "2026-04-03", name: "Karfreitag" },
        { date: "2026-04-06", name: "Ostermontag" },
      ],
    });
  });

  it("names the next holiday when the visible days have none", () => {
    expect(holidaysForNotice(holidays, ["2026-04-07", "2026-04-08"])).toEqual({
      next: true,
      items: [{ date: "2026-05-01", name: "Tag der Arbeit" }],
    });
  });

  it("says nothing when no holiday follows", () => {
    expect(holidaysForNotice(holidays, ["2026-12-01"])).toBeNull();
    expect(holidaysForNotice({}, ["2026-04-03"])).toBeNull();
  });
});

describe("holidayMinutes", () => {
  const span = { from: "2026-11-01", to: "2026-11-30" };

  it("counts capacity on holidays that fall on working days", () => {
    // Veterans Day (Wednesday) and Thanksgiving (Thursday): 8 hours each at 40 hours a week.
    expect(holidayMinutes(2400, span, null, ["2026-11-11", "2026-11-26"])).toBe(960);
  });

  it("ignores weekends, dates outside the span, repeats and days after archiving", () => {
    expect(holidayMinutes(2400, span, null, ["2026-11-14", "2026-12-25", "2026-11-26", "2026-11-26"])).toBe(480);
    expect(holidayMinutes(2400, span, "2026-11-20", ["2026-11-11", "2026-11-26"])).toBe(480);
  });

  it("uses a part-time person's capacity", () => {
    expect(holidayMinutes(1200, span, null, ["2026-11-26"])).toBe(240);
  });
});

describe("availableMinutesWithHolidays", () => {
  it("subtracts holidays and time off from base capacity", () => {
    expect(availableMinutesWithHolidays(9600, 480, 960)).toBe(8160);
  });

  it("does not subtract time off logged on a holiday twice", () => {
    expect(availableMinutesWithHolidays(9600, 480, 960, 480)).toBe(8640);
    expect(availableMinutesWithHolidays(9600, 2000, 960, 2000)).toBe(7600);
  });

  it("never goes below 0", () => {
    expect(availableMinutesWithHolidays(480, 480, 480)).toBe(0);
  });
});
