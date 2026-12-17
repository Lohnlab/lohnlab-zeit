/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { applyColorMode, isColorModeSetting, resolveColorMode } from "./color-mode";

describe("isColorModeSetting", () => {
  it("accepts system, light and dark", () => {
    expect(isColorModeSetting("system")).toBe(true);
    expect(isColorModeSetting("light")).toBe(true);
    expect(isColorModeSetting("dark")).toBe(true);
    expect(isColorModeSetting("auto")).toBe(false);
    expect(isColorModeSetting(null)).toBe(false);
  });
});

describe("resolveColorMode", () => {
  it("returns light or dark for fixed settings", () => {
    expect(resolveColorMode("light")).toBe("light");
    expect(resolveColorMode("dark")).toBe("dark");
  });
});

describe("applyColorMode", () => {
  it("sets and clears data-theme on the root", () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: query.includes("dark"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });

    const root = document.createElement("html");
    applyColorMode(root, "dark");
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");

    applyColorMode(root, "light");
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(root.style.colorScheme).toBe("light");

    applyColorMode(root, "system");
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(root.style.colorScheme).toBe("dark");
  });
});
