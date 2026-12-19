import { hostnameFromUrl, loadSettings } from "./storage.js";
import { newSegmentId, withActivity } from "./session.js";

const SLEEP_GAP_MS = 5 * 60_000;
const TITLE_MAX = 300;

async function popupIsOpen() {
  if (!chrome.runtime?.getContexts) return false;
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ["POPUP"] });
    return contexts.length > 0;
  } catch {
    return false;
  }
}

function todayInTimezone(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function truncateTitle(title) {
  const t = (title || "").replace(/\s+/g, " ").trim();
  return t.length <= TITLE_MAX ? t : t.slice(0, TITLE_MAX);
}

function isTrackableUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function denied(host, denyHosts) {
  if (!host) return true;
  return (denyHosts || []).some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * Close the open segment into the queue/today list when duration is enough.
 * @param {import("./session.js").ActivityStore} s
 * @param {number} endedAt
 * @param {number} minMs
 */
function closeOpen(s, endedAt, minMs) {
  const open = s.open;
  if (!open) return;
  const start = open.startedAt;
  const end = Math.max(start, endedAt);
  const duration = end - start;
  s.open = null;
  if (duration < minMs) return;
  const seg = {
    clientSegmentId: open.clientSegmentId,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(end).toISOString(),
    host: open.host,
    url: open.url || null,
    title: truncateTitle(open.title),
    client: "chrome-extension",
  };
  s.queue.push(seg);
  s.today.unshift({
    clientSegmentId: seg.clientSegmentId,
    startedAt: seg.startedAt,
    endedAt: seg.endedAt,
    host: seg.host,
    title: seg.title,
  });
  s.today = s.today.slice(0, 40);
}

/**
 * Re-derive tracking state from Chrome APIs and commit segment deltas.
 * @returns {Promise<import("./session.js").ActivityStore>}
 */
export async function evaluateState() {
  const settings = await loadSettings();
  const configured = Boolean(settings.baseUrl && settings.token && settings.accountId);
  const idleMinutes = Math.max(1, settings.idleMinutes || 5);
  chrome.idle.setDetectionInterval(idleMinutes * 60);

  const idleState = await chrome.idle.queryState(idleMinutes * 60);
  const winId = await chrome.windows.getLastFocused({ populate: false }).catch(() => null);
  // Opening the action popup makes Chrome report the browser window as unfocused.
  // The page behind the popup is still the active tab, so keep tracking it.
  const popupOpen = await popupIsOpen();
  const windowFocused = Boolean(winId && winId.focused !== false && winId.id !== chrome.windows.WINDOW_ID_NONE);
  const focused = windowFocused || Boolean(popupOpen && winId && winId.id !== chrome.windows.WINDOW_ID_NONE);
  let tab = null;
  if (focused && winId?.id != null) {
    const tabs = await chrome.tabs.query({ active: true, windowId: winId.id });
    tab = tabs[0] ?? null;
  } else if (focused) {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    tab = tabs[0] ?? null;
  }

  const url = tab?.url || "";
  const title = tab?.title || "";
  const host = hostnameFromUrl(url);
  const now = Date.now();

  return withActivity((s) => {
    const day = todayInTimezone(settings.timezone || "Europe/Berlin");
    if (s.todayDate !== day) {
      s.todayDate = day;
      s.today = [];
    }

    if (!configured) {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "setup";
      return s;
    }
    if (!s.trackingEnabled) {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "paused";
      return s;
    }
    if (idleState === "locked") {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "locked";
      return s;
    }
    if (idleState === "idle") {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "idle";
      return s;
    }
    if (!focused) {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "unfocused";
      return s;
    }
    if (!isTrackableUrl(url) || denied(host, s.denyHosts)) {
      if (s.open) closeOpen(s, now, s.minSegmentMs);
      s.state = "ignored";
      return s;
    }

    s.state = "tracking";
    const open = s.open;
    if (open) {
      if (now - open.lastCommitAt > SLEEP_GAP_MS) {
        // Machine slept: drop the open span instead of crediting offline time.
        s.open = null;
      } else if (open.host === host) {
        open.lastCommitAt = now;
        open.title = truncateTitle(title) || open.title;
        open.url = url || open.url;
        return s;
      } else {
        closeOpen(s, now, s.minSegmentMs);
      }
    }

    s.open = {
      clientSegmentId: newSegmentId(),
      host,
      url,
      title: truncateTitle(title),
      startedAt: now,
      lastCommitAt: now,
    };
    return s;
  });
}

/** Heartbeat: commit open segment progress and return store. */
export async function heartbeat() {
  const store = await evaluateState();
  await withActivity((s) => {
    if (s.open && s.state === "tracking") {
      s.open.lastCommitAt = Date.now();
    }
    return s;
  });
  return store;
}
