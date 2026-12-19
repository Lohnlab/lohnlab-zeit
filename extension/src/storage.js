/** @typedef {{ host: string, projectId: number, taskId?: number, projectName?: string, taskName?: string }} DomainRule */
/** @typedef {{
 *   baseUrl: string,
 *   token: string,
 *   accountId: string,
 *   timezone?: string,
 *   rules: DomainRule[],
 *   lastProjectId?: number,
 *   lastTaskId?: number,
 *   idleMinutes: number,
 *   workspaceSlug?: string
 * }} Settings */

export const DEFAULT_APP_URL = "https://zeit.lohnlab.de";

const DEFAULTS = {
  baseUrl: DEFAULT_APP_URL,
  token: "",
  accountId: "",
  timezone: "Europe/Berlin",
  rules: [],
  idleMinutes: 5,
  workspaceSlug: "",
};

const KEYS = Object.keys(DEFAULTS).concat(["denyHosts"]);

/** Move older sync copies into local storage once, then keep secrets off Chrome Sync. */
async function migrateFromSync() {
  const local = await chrome.storage.local.get(KEYS);
  if (local.token || local.accountId) return;
  const synced = await chrome.storage.sync.get(null);
  if (!synced || (!synced.token && !synced.accountId && !synced.baseUrl)) return;
  /** @type {Record<string, unknown>} */
  const patch = {};
  for (const key of KEYS) {
    if (synced[key] !== undefined) patch[key] = synced[key];
  }
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
  await chrome.storage.sync.remove(KEYS);
}

/** @returns {Promise<Settings>} */
export async function loadSettings() {
  await migrateFromSync();
  const raw = await chrome.storage.local.get(KEYS);
  return {
    ...DEFAULTS,
    ...raw,
    baseUrl: typeof raw.baseUrl === "string" && raw.baseUrl ? raw.baseUrl : DEFAULTS.baseUrl,
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    idleMinutes: typeof raw.idleMinutes === "number" ? raw.idleMinutes : DEFAULTS.idleMinutes,
  };
}

/** @param {Partial<Settings>} patch */
export async function saveSettings(patch) {
  await chrome.storage.local.set(patch);
}

export function hostnameFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

/** @param {DomainRule[]} rules @param {string} host */
export function findRule(rules, host) {
  if (!host) return null;
  const exact = rules.find((r) => r.host === host);
  if (exact) return exact;
  return rules.find((r) => host === r.host || host.endsWith(`.${r.host}`)) ?? null;
}
