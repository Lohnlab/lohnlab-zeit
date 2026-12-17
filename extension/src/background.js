import { fetchRunningTimer } from "./api.js";
import { loadSettings } from "./storage.js";

const ALARM = "zeit-timer-tick";

async function refreshBadge() {
  try {
    const s = await loadSettings();
    if (!s.baseUrl || !s.token || !s.accountId) {
      await chrome.action.setBadgeText({ text: "" });
      return null;
    }
    const running = await fetchRunningTimer();
    if (!running) {
      await chrome.action.setBadgeText({ text: "" });
      await chrome.action.setTitle({ title: "LohnLab Zeit" });
      return null;
    }
    const started = running.timer_started_at || running.created_at;
    const label = formatElapsed(started);
    await chrome.action.setBadgeBackgroundColor({ color: "#2037b9" });
    await chrome.action.setBadgeText({ text: label.length > 4 ? label.slice(0, 4) : label });
    const project = running.project?.name || "Timer";
    await chrome.action.setTitle({ title: `LohnLab Zeit · ${project} · ${formatElapsed(started, true)}` });
    return running;
  } catch {
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#cc3a33" });
    return null;
  }
}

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

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  void refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  void refreshBadge();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void refreshBadge();
});

chrome.idle.onStateChanged.addListener(async (state) => {
  if (state !== "idle" && state !== "locked") return;
  const s = await loadSettings();
  const minutes = Math.max(1, s.idleMinutes || 5);
  chrome.idle.setDetectionInterval(minutes * 60);
  // Hint only: do not auto-stop (avoids surprising cuts). Badge title notes idle.
  const running = await refreshBadge();
  if (running) {
    await chrome.action.setTitle({
      title: `LohnLab Zeit · Pause (Idle) · ${running.project?.name || "Timer"}`,
    });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "refreshBadge") {
    void refreshBadge().then((r) => sendResponse({ ok: true, running: !!r }));
    return true;
  }
  if (msg?.type === "getActiveTab") {
    void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      const tab = tabs[0];
      sendResponse({
        url: tab?.url ?? "",
        title: tab?.title ?? "",
      });
    });
    return true;
  }
  return false;
});

void loadSettings().then((s) => {
  chrome.idle.setDetectionInterval(Math.max(1, s.idleMinutes || 5) * 60);
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  void refreshBadge();
});
