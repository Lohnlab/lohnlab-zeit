/**
 * Signals to the LohnLab Zeit web app that this extension is installed.
 * The page reads data-lohnlab-zeit-extension and the CustomEvent below.
 * The connect page hands a minted token over with postMessage on the same origin.
 */
const ATTR = "data-lohnlab-zeit-extension";
const VERSION = chrome.runtime.getManifest().version;
const CONNECT_TYPE = "lohnlab-zeit-extension-connect";
const CONNECTED_TYPE = "lohnlab-zeit-extension-connected";

function announce() {
  document.documentElement.setAttribute(ATTR, VERSION);
  window.dispatchEvent(
    new CustomEvent("lohnlab-zeit-extension", {
      detail: { installed: true, version: VERSION },
    }),
  );
}

announce();

// SPA navigations keep the same document; re-announce if something cleared the attribute.
const observer = new MutationObserver(() => {
  if (document.documentElement.getAttribute(ATTR) !== VERSION) announce();
});
observer.observe(document.documentElement, { attributes: true, attributeFilter: [ATTR] });

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.type !== CONNECT_TYPE) return;
  const token = typeof data.token === "string" ? data.token : "";
  const accountId = typeof data.accountId === "string" ? data.accountId : "";
  const slug = typeof data.slug === "string" ? data.slug : "";
  const appUrl = typeof data.appUrl === "string" ? data.appUrl : "";
  if (!token || !accountId || !appUrl) return;
  chrome.runtime.sendMessage(
    { type: "saveConnection", token, accountId, workspaceSlug: slug, baseUrl: appUrl },
    (res) => {
      window.postMessage({ type: CONNECTED_TYPE, ok: Boolean(res?.ok) }, window.location.origin);
    },
  );
});
