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

const DEFAULTS = {
  baseUrl: "",
  token: "",
  accountId: "",
  timezone: "Europe/Berlin",
  rules: [],
  idleMinutes: 5,
  workspaceSlug: "",
};

/** @returns {Promise<Settings>} */
export async function loadSettings() {
  const raw = await chrome.storage.sync.get(null);
  return {
    ...DEFAULTS,
    ...raw,
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    idleMinutes: typeof raw.idleMinutes === "number" ? raw.idleMinutes : DEFAULTS.idleMinutes,
  };
}

/** @param {Partial<Settings>} patch */
export async function saveSettings(patch) {
  await chrome.storage.sync.set(patch);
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
