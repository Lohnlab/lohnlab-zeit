/**
 * Signals to the LohnLab Zeit web app that this extension is installed.
 * The page reads data-lohnlab-zeit-extension and the CustomEvent below.
 */
const ATTR = "data-lohnlab-zeit-extension";
const VERSION = chrome.runtime.getManifest().version;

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
