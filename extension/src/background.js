import { refreshBadge } from "./badge.js";
import { loadSettings, saveSettings } from "./storage.js";
import { flushQueue } from "./sync.js";
import { evaluateState, heartbeat } from "./tracker.js";
import { withActivity } from "./session.js";

const ALARM_TIMER = "zeit-timer-tick";
const ALARM_ACTIVITY = "activity-heartbeat";

async function ensureAlarms() {
  await chrome.alarms.create(ALARM_TIMER, { periodInMinutes: 1 });
  await chrome.alarms.create(ALARM_ACTIVITY, { periodInMinutes: 1 });
}

async function tickActivity() {
  await heartbeat();
  await flushQueue();
  await refreshBadge();
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarms();
  void tickActivity();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureAlarms();
  void tickActivity();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_ACTIVITY || alarm.name === ALARM_TIMER) void tickActivity();
});

chrome.tabs.onActivated.addListener(() => {
  void evaluateState().then(() => refreshBadge());
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.status === "complete" || changeInfo.url || changeInfo.title) {
    void evaluateState().then(() => refreshBadge());
  }
});

chrome.windows.onFocusChanged.addListener(() => {
  void evaluateState().then(() => refreshBadge());
});

chrome.idle.onStateChanged.addListener(() => {
  void evaluateState().then(() => refreshBadge());
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "refreshBadge") {
    void refreshBadge().then((r) => sendResponse({ ok: true, running: !!r.running, activity: r.activity }));
    return true;
  }
  if (msg?.type === "evaluateState") {
    void evaluateState()
      .then((s) => refreshBadge().then(() => sendResponse({ ok: true, activity: s })))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "flushSync") {
    void flushQueue()
      .then((r) => refreshBadge().then(() => sendResponse(r)))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg?.type === "setTracking") {
    void withActivity((s) => {
      s.trackingEnabled = Boolean(msg.enabled);
      return s;
    })
      .then(() => evaluateState())
      .then((s) => refreshBadge().then(() => sendResponse({ ok: true, activity: s })));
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
  if (msg?.type === "getActivity") {
    void evaluateState().then((s) => sendResponse({ ok: true, activity: s }));
    return true;
  }
  if (msg?.type === "saveConnection") {
    const baseUrl = typeof msg.baseUrl === "string" ? msg.baseUrl.replace(/\/$/, "") : "";
    const token = typeof msg.token === "string" ? msg.token : "";
    const accountId = typeof msg.accountId === "string" ? msg.accountId : "";
    const workspaceSlug = typeof msg.workspaceSlug === "string" ? msg.workspaceSlug : "";
    if (!baseUrl || !token || !accountId) {
      sendResponse({ ok: false, error: "incomplete" });
      return false;
    }
    void saveSettings({ baseUrl, token, accountId, workspaceSlug })
      .then(() => evaluateState())
      .then(() => refreshBadge())
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  return false;
});

void loadSettings().then(async (s) => {
  chrome.idle.setDetectionInterval(Math.max(1, s.idleMinutes || 5) * 60);
  await ensureAlarms();
  await tickActivity();
});
