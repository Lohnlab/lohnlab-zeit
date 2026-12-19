import { describe, expect, it } from "vitest";
import { CHROME_EXTENSION_STORE_FALLBACK, chromeExtensionHref, chromeExtensionIsStore } from "./chrome-extension";

describe("chromeExtensionHref", () => {
  it("uses the store listing when it is set", () => {
    expect(chromeExtensionHref(" https://chromewebstore.google.com/detail/lohnlab-zeit/abc ")).toBe(
      "https://chromewebstore.google.com/detail/lohnlab-zeit/abc",
    );
  });

  it("falls back to the extension folder while the store listing is missing", () => {
    expect(chromeExtensionHref("")).toBe(CHROME_EXTENSION_STORE_FALLBACK);
    expect(chromeExtensionHref(undefined)).toBe(CHROME_EXTENSION_STORE_FALLBACK);
  });

  it("recognises a store address", () => {
    expect(chromeExtensionIsStore("https://chromewebstore.google.com/detail/x")).toBe(true);
    expect(chromeExtensionIsStore(CHROME_EXTENSION_STORE_FALLBACK)).toBe(false);
  });
});
