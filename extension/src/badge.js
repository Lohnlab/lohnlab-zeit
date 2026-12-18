import { fetchRunningTimer } from "./api.js";
import { loadSettings } from "./storage.js";
import { readActivity } from "./session.js";

const STATE_LABEL = {
  setup: "Verbindung fehlt",
  paused: "Erfassung pausiert",
  unfocused: "Chrome nicht fokussiert",
  idle: "Idle",
  locked: "Gesperrt",
  tracking: "Erfasst",
  ignored: "Seite nicht erfasst",
  error: "Fehler",
  syncing: "Synchronisiert",
};

function formatElapsed(iso, long = false) {
  if (!iso) return "…";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (long) return `${h}:${String(m).padStart(2, "0")}`;
  if (h > 9) return `${h}h`;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}`;
  return `:${String(m).padStart(2, "0")}`;
}

function hostBadge(host) {
  if (!host) return "·";
  const parts = host.split(".");
  const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return base.slice(0, 3).toUpperCase();
}

/** Refresh toolbar badge from timer + activity state. */
export async function refreshBadge() {
  try {
    const [settings, activity] = await Promise.all([loadSettings(), readActivity()]);
    const queueN = activity.queue?.length || 0;
    let state = activity.state || "setup";
    if (activity.lastError) state = "error";
    else if (activity.syncing) state = "syncing";

    let running = null;
    if (settings.baseUrl && settings.token && settings.accountId) {
      try {
        running = await fetchRunningTimer();
      } catch {
        running = null;
        if (!activity.lastError) {
          await chrome.action.setBadgeText({ text: "!" });
          await chrome.action.setBadgeBackgroundColor({ color: "#cc3a33" });
          await chrome.action.setTitle({ title: "LohnLab Zeit · Verbindung prüfen" });
          return { running: null, activity };
        }
      }
    }

    const lines = ["LohnLab Zeit"];
    lines.push(STATE_LABEL[state] || state);
    if (activity.open?.host) lines.push(activity.open.host);
    if (activity.open?.title) lines.push(activity.open.title.slice(0, 80));
    if (queueN) lines.push(`${queueN} Segmente warten auf Sync`);
    if (activity.lastError) lines.push(activity.lastError);

    if (running) {
      const started = running.timer_started_at || running.created_at;
      const label = formatElapsed(started);
      await chrome.action.setBadgeBackgroundColor({ color: "#2037b9" });
      await chrome.action.setBadgeText({ text: label.length > 4 ? label.slice(0, 4) : label });
      const project = running.project?.name || "Timer";
      lines.unshift(`Timer · ${project} · ${formatElapsed(started, true)}`);
      await chrome.action.setTitle({ title: lines.join("\n") });
      return { running, activity };
    }

    if (state === "error") {
      await chrome.action.setBadgeText({ text: "!" });
      await chrome.action.setBadgeBackgroundColor({ color: "#cc3a33" });
    } else if (state === "tracking") {
      await chrome.action.setBadgeBackgroundColor({ color: "#0d9488" });
      await chrome.action.setBadgeText({ text: hostBadge(activity.open?.host) });
    } else if (state === "idle" || state === "paused" || state === "locked" || state === "unfocused") {
      await chrome.action.setBadgeBackgroundColor({ color: "#64748b" });
      await chrome.action.setBadgeText({ text: "‖" });
    } else if (state === "setup") {
      await chrome.action.setBadgeText({ text: "" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }

    await chrome.action.setTitle({ title: lines.join("\n") });
    return { running: null, activity };
  } catch {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#cc3a33" });
    return { running: null, activity: null };
  }
}
