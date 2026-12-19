/** Chrome Web Store listing, or the extension folder while the listing is unpublished. */
export const CHROME_EXTENSION_STORE_FALLBACK = "https://github.com/Lohnlab/lohnlab-zeit/tree/main/extension";

export function chromeExtensionHref(storeUrl = process.env.NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL): string {
  const url = storeUrl?.trim();
  return url || CHROME_EXTENSION_STORE_FALLBACK;
}

export function chromeExtensionIsStore(href: string): boolean {
  return href.startsWith("https://chromewebstore.google.com/") || href.startsWith("https://chrome.google.com/webstore");
}
