/** Local activity session and finished segments. Lives in chrome.storage.local (MV3-safe). */

const KEY = "activity";

/** @typedef {{
 *   trackingEnabled: boolean,
 *   minSegmentMs: number,
 *   switchToleranceMs: number,
 *   denyHosts: string[],
 *   state: string,
 *   open: null | { clientSegmentId: string, host: string, url: string, title: string, startedAt: number, lastCommitAt: number },
 *   queue: Array<{ clientSegmentId: string, startedAt: string, endedAt: string, host: string, url: string | null, title: string, client: string }>,
 *   today: Array<{ clientSegmentId: string, startedAt: string, endedAt: string, host: string, title: string }>,
 *   todayDate: string,
 *   lastError: string | null,
 *   syncing: boolean
 * }} ActivityStore */

/** @type {Promise<void>} */
let chain = Promise.resolve();

/** Serialize read-modify-write on activity storage. */
export function withActivity(mutator) {
  const run = chain.then(async () => {
    const raw = await chrome.storage.local.get(KEY);
    /** @type {ActivityStore} */
    const store = {
      trackingEnabled: true,
      minSegmentMs: 15_000,
      switchToleranceMs: 10_000,
      denyHosts: [],
      state: "setup",
      open: null,
      queue: [],
      today: [],
      todayDate: "",
      lastError: null,
      syncing: false,
      ...(raw[KEY] && typeof raw[KEY] === "object" ? raw[KEY] : {}),
    };
    if (!Array.isArray(store.queue)) store.queue = [];
    if (!Array.isArray(store.today)) store.today = [];
    if (!Array.isArray(store.denyHosts)) store.denyHosts = [];
    const next = await mutator(store);
    await chrome.storage.local.set({ [KEY]: next ?? store });
    return next ?? store;
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function readActivity() {
  return withActivity((s) => s);
}

export function newSegmentId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `seg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
