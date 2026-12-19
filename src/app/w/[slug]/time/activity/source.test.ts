import { describe, expect, it } from "vitest";
import { activitySourceLabel, rawSuggestionMinutes } from "./source";

describe("activitySourceLabel", () => {
  it("names the Mac app when every segment came from the desktop client", () => {
    expect(activitySourceLabel(["desktop-macos"])).toBe("Aus der Mac-App");
  });

  it("keeps the browser label for extension clients", () => {
    expect(activitySourceLabel(["chrome-extension"])).toBe("Aus dem Browser");
  });

  it("uses a neutral title when both sources are present", () => {
    expect(activitySourceLabel(["desktop-macos", "chrome-extension"])).toBe("Aktivität");
  });
});

describe("rawSuggestionMinutes", () => {
  it("keeps short spans instead of rounding them up to five minutes", () => {
    expect(rawSuggestionMinutes("2026-12-19T11:51:06.000Z", "2026-12-19T11:52:14.000Z")).toBe(1);
  });
});
