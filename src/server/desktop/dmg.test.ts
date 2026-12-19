import { describe, expect, it } from "vitest";
import { DEFAULT_MACOS_DMG_URL, macosDmgUrl } from "./dmg";

describe("macosDmgUrl", () => {
  it("uses the GitHub release when MACOS_DMG_URL is unset", () => {
    expect(macosDmgUrl({})).toBe(DEFAULT_MACOS_DMG_URL);
  });

  it("accepts an https override", () => {
    expect(macosDmgUrl({ MACOS_DMG_URL: " https://cdn.example.com/LohnLab-Zeit.dmg " })).toBe(
      "https://cdn.example.com/LohnLab-Zeit.dmg",
    );
  });

  it("ignores a non-https override", () => {
    expect(macosDmgUrl({ MACOS_DMG_URL: "http://cdn.example.com/app.dmg" })).toBe(DEFAULT_MACOS_DMG_URL);
  });
});
