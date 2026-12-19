import {
  fetchMe,
  fetchProjects,
  fetchRunningTimer,
  startTimer,
  stopTimer,
  todayInTimezone,
} from "./api.js";
import { DEFAULT_APP_URL, findRule, hostnameFromUrl, loadSettings, saveSettings } from "./storage.js";

/** @type {Awaited<ReturnType<typeof fetchProjects>>} */
let projects = [];
/** @type {Awaited<ReturnType<typeof fetchRunningTimer>>} */
let running = null;
let tabHost = "";
let tabTitle = "";
let tabUrl = "";
let elapsedTimer = null;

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

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const el = {
  error: $("error"),
  subtitle: $("subtitle"),
  login: $("view-login"),
  main: $("view-main"),
  settings: $("view-settings"),
  btnLogin: $("btn-login"),
  btnLoginFallback: $("btn-login-fallback"),
  btnLoginSettings: $("btn-login-settings"),
  manualFallback: /** @type {HTMLDetailsElement} */ ($("manual-fallback")),
  statusBar: $("status-bar"),
  statusText: $("status-text"),
  btnToggleTracking: /** @type {HTMLButtonElement} */ ($("btn-toggle-tracking")),
  ctxHost: $("ctx-host"),
  ctxTitle: $("ctx-title"),
  ctxLive: $("ctx-live"),
  ctxHint: $("ctx-hint"),
  todaySummary: $("today-summary"),
  linkReview: /** @type {HTMLAnchorElement} */ ($("link-review")),
  panelRunning: $("panel-running"),
  panelStart: $("panel-start"),
  runElapsed: $("run-elapsed"),
  runMeta: $("run-meta"),
  project: /** @type {HTMLSelectElement} */ ($("project")),
  task: /** @type {HTMLSelectElement} */ ($("task")),
  notes: /** @type {HTMLTextAreaElement} */ ($("notes")),
  btnStart: /** @type {HTMLButtonElement} */ ($("btn-start")),
  btnStop: /** @type {HTMLButtonElement} */ ($("btn-stop")),
  btnSaveRule: /** @type {HTMLButtonElement} */ ($("btn-save-rule")),
  btnSettings: $("btn-settings"),
  btnBack: $("btn-back"),
  btnSaveSettings: /** @type {HTMLButtonElement} */ ($("btn-save-settings")),
  btnSyncNow: /** @type {HTMLButtonElement} */ ($("btn-sync-now")),
  miniTimeline: $("mini-timeline"),
  baseUrl: /** @type {HTMLInputElement} */ ($("baseUrl")),
  accountId: /** @type {HTMLInputElement} */ ($("accountId")),
  workspaceSlug: /** @type {HTMLInputElement} */ ($("workspaceSlug")),
  token: /** @type {HTMLInputElement} */ ($("token")),
  idleMinutes: /** @type {HTMLInputElement} */ ($("idleMinutes")),
  denyHosts: /** @type {HTMLInputElement} */ ($("denyHosts")),
  rulesList: $("rules-list"),
};

/** @type {any} */
let activity = null;
let liveTick = null;

function showError(msg) {
  if (!msg) {
    el.error.classList.add("hidden");
    el.error.textContent = "";
    return;
  }
  el.error.textContent = msg;
  el.error.classList.remove("hidden");
}

function showView(name) {
  el.login.classList.toggle("hidden", name !== "login");
  el.main.classList.toggle("hidden", name !== "main");
  el.settings.classList.toggle("hidden", name !== "settings");
}

function showSettings(on) {
  showView(on ? "settings" : "main");
}

function appBase(settings) {
  return (settings.baseUrl || DEFAULT_APP_URL).replace(/\/$/, "");
}

async function openConnect() {
  const settings = await loadSettings();
  let base = appBase(settings);
  try {
    const tab = await chrome.runtime.sendMessage({ type: "getActiveTab" });
    const u = new URL(tab?.url || "");
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    const known = u.hostname === "zeit.lohnlab.de" || u.hostname.endsWith(".lohnlab.de") || u.hostname.endsWith(".onrender.com");
    if ((u.protocol === "http:" || u.protocol === "https:") && (local || known)) base = u.origin;
  } catch {
    /* keep stored or default URL */
  }
  await chrome.tabs.create({ url: `${base}/chrome-erweiterung/verbinden` });
}

function formatElapsed(iso) {
  if (!iso) return "0:00";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fillProjects(selectedId) {
  el.project.innerHTML = "";
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = projects.length ? "Projekt wählen" : "Keine Projekte";
  el.project.appendChild(empty);
  for (const p of projects) {
    const opt = document.createElement("option");
    opt.value = String(p.id);
    opt.textContent = p.clientName ? `${p.clientName} · ${p.name}` : p.name;
    el.project.appendChild(opt);
  }
  if (selectedId) el.project.value = String(selectedId);
}

function fillTasks(projectId, selectedTaskId) {
  el.task.innerHTML = "";
  const p = projects.find((x) => x.id === projectId);
  const tasks = p?.taskAssignments ?? [];
  if (!tasks.length) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Keine Aufgabe am Projekt";
    el.task.appendChild(opt);
    return;
  }
  for (const t of tasks) {
    const opt = document.createElement("option");
    opt.value = String(t.id);
    opt.textContent = t.name;
    el.task.appendChild(opt);
  }
  if (selectedTaskId && tasks.some((t) => t.id === selectedTaskId)) {
    el.task.value = String(selectedTaskId);
  }
}

function defaultNote() {
  if (tabHost && tabTitle) return `${tabHost}: ${tabTitle}`.slice(0, 200);
  return tabHost || tabTitle || "";
}

function applyRuleOrDefaults(settings) {
  const rule = findRule(settings.rules || [], tabHost);
  el.ctxHint.classList.add("hidden");
  if (rule) {
    fillProjects(rule.projectId);
    fillTasks(rule.projectId, rule.taskId);
    el.ctxHint.textContent = `Regel: ${rule.projectName || "Projekt"}`;
    el.ctxHint.classList.remove("hidden");
  } else if (settings.lastProjectId) {
    fillProjects(settings.lastProjectId);
    fillTasks(settings.lastProjectId, settings.lastTaskId);
  } else {
    fillProjects();
    fillTasks(0);
  }
  el.notes.value = defaultNote();
}

function formatSegDur(startedAt, endedAt) {
  const ms = Date.parse(endedAt) - Date.parse(startedAt);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}` : `0:${String(mm).padStart(2, "0")}`;
}

function renderActivity() {
  clearInterval(liveTick);
  if (!activity) return;
  const state = activity.lastError ? "error" : activity.state || "setup";
  el.statusBar.dataset.state = state;
  el.statusText.textContent = activity.lastError
    ? activity.lastError.slice(0, 80)
    : STATE_LABEL[state] || state;
  el.btnToggleTracking.textContent = activity.trackingEnabled === false ? "Fortsetzen" : "Pause";

  if (activity.open?.host && state === "tracking") {
    el.ctxHost.textContent = activity.open.host;
    el.ctxTitle.textContent = activity.open.title || "";
    const tick = () => {
      el.ctxLive.textContent = `Aktuell ${formatElapsed(new Date(activity.open.startedAt).toISOString())}`;
    };
    tick();
    liveTick = setInterval(tick, 1000);
  } else {
    el.ctxLive.textContent = "";
  }

  const todayMs = (activity.today || []).reduce((n, s) => {
    const d = Date.parse(s.endedAt) - Date.parse(s.startedAt);
    return n + (Number.isFinite(d) ? d : 0);
  }, 0);
  const openMs =
    activity.open && state === "tracking" ? Math.max(0, Date.now() - activity.open.startedAt) : 0;
  const totalMin = Math.round((todayMs + openMs) / 60000);
  const q = activity.queue?.length || 0;
  el.todaySummary.textContent = `Heute: ${totalMin} Min · ${(activity.today || []).length} Segmente${q ? ` · ${q} Sync` : ""}`;

  el.miniTimeline.innerHTML = "";
  const rows = (activity.today || []).slice(0, 8);
  if (!rows.length) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="mh">Noch keine Segmente heute</span>`;
    el.miniTimeline.appendChild(li);
  } else {
    for (const row of rows) {
      const li = document.createElement("li");
      li.innerHTML = `<span class="mh"></span><span class="md"></span><span class="mt"></span>`;
      li.querySelector(".mh").textContent = row.host;
      li.querySelector(".md").textContent = formatSegDur(row.startedAt, row.endedAt);
      li.querySelector(".mt").textContent = row.title || "";
      el.miniTimeline.appendChild(li);
    }
  }
}

function renderRunning() {
  clearInterval(elapsedTimer);
  if (running) {
    el.panelRunning.classList.remove("hidden");
    el.panelStart.classList.add("hidden");
    const project = running.project?.name || "Projekt";
    const client = running.client?.name ? `${running.client.name} · ` : "";
    el.runMeta.textContent = `${client}${project}`;
    el.subtitle.textContent = "Läuft";
    const started = running.timer_started_at || running.created_at;
    const tick = () => {
      el.runElapsed.textContent = formatElapsed(started);
    };
    tick();
    elapsedTimer = setInterval(tick, 1000);
  } else {
    el.panelRunning.classList.add("hidden");
    el.panelStart.classList.remove("hidden");
    el.subtitle.textContent = tabHost || "Timer";
  }
  renderActivity();
}

async function loadTabContext() {
  const res = await chrome.runtime.sendMessage({ type: "getActiveTab" });
  tabUrl = res?.url || "";
  tabTitle = res?.title || "";
  tabHost = hostnameFromUrl(tabUrl);
  el.ctxHost.textContent = tabHost || "Keine Website";
  el.ctxTitle.textContent = tabTitle || (tabHost ? "" : "Öffne eine http(s)-Seite.");
}

async function bootstrap() {
  showError("");
  const settings = await loadSettings();
  if (!settings.token || !settings.accountId) {
    showView("login");
    fillSettingsForm(settings);
    return;
  }
  showView("main");

  try {
    const me = await fetchMe();
    // Harvest user.timezone is a Rails name; map common ones, else keep Europe/Berlin.
    const tz = ianaFromHarvestTimezone(me?.timezone) || settings.timezone || "Europe/Berlin";
    if (tz !== settings.timezone) {
      await saveSettings({ timezone: tz });
      settings.timezone = tz;
    }
    el.subtitle.textContent = me?.first_name || me?.email || "Verbunden";
    projects = await fetchProjects();
    running = await fetchRunningTimer();
    applyRuleOrDefaults(settings);
    const act = await chrome.runtime.sendMessage({ type: "getActivity" });
    activity = act?.activity ?? null;
    updateReviewLink(settings);
    renderRunning();
    chrome.runtime.sendMessage({ type: "refreshBadge" });
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
    showView("login");
    fillSettingsForm(settings);
  }
}

function updateReviewLink(settings) {
  const base = (settings.baseUrl || "").replace(/\/$/, "");
  const slug = (settings.workspaceSlug || settings.accountId || "").trim();
  if (base && slug && !/^\d+$/.test(slug)) {
    el.linkReview.href = `${base}/w/${encodeURIComponent(slug)}/time?activity=1`;
    el.linkReview.classList.remove("hidden");
  } else if (base) {
    el.linkReview.href = `${base}/start`;
    el.linkReview.classList.remove("hidden");
  } else {
    el.linkReview.href = "#";
  }
}

/** @param {unknown} railsName */
function ianaFromHarvestTimezone(railsName) {
  if (typeof railsName !== "string" || !railsName) return "";
  if (railsName.includes("/")) return railsName;
  // Inverse of common ActiveSupport names (see src/domain/harvest-api/timezones.ts).
  const map = {
    UTC: "UTC",
    Berlin: "Europe/Berlin",
    London: "Europe/London",
    Paris: "Europe/Paris",
    Amsterdam: "Europe/Amsterdam",
    Vienna: "Europe/Vienna",
    Zurich: "Europe/Zurich",
    Rome: "Europe/Rome",
    Madrid: "Europe/Madrid",
    Prague: "Europe/Prague",
    Warsaw: "Europe/Warsaw",
    Stockholm: "Europe/Stockholm",
    Copenhagen: "Europe/Copenhagen",
    Helsinki: "Europe/Helsinki",
    Athens: "Europe/Athens",
    Dublin: "Europe/Dublin",
    Lisbon: "Europe/Lisbon",
    Brussels: "Europe/Brussels",
  };
  return map[railsName] || "Europe/Berlin";
}

function fillSettingsForm(settings) {
  el.baseUrl.value = settings.baseUrl || DEFAULT_APP_URL;
  el.accountId.value = settings.accountId || "";
  el.workspaceSlug.value = settings.workspaceSlug || "";
  el.token.value = settings.token || "";
  el.idleMinutes.value = String(settings.idleMinutes ?? 5);
  void chrome.runtime.sendMessage({ type: "getActivity" }).then((r) => {
    const deny = r?.activity?.denyHosts;
    el.denyHosts.value = Array.isArray(deny) ? deny.join(", ") : "";
  });
  renderRules(settings.rules || []);
}

function renderRules(rules) {
  el.rulesList.innerHTML = "";
  if (!rules.length) {
    const p = document.createElement("p");
    p.className = "help";
    p.textContent = "Noch keine Regeln.";
    el.rulesList.appendChild(p);
    return;
  }
  for (const r of rules) {
    const row = document.createElement("div");
    row.className = "rule";
    const label = document.createElement("span");
    label.textContent = `${r.host} → ${r.projectName || r.projectId}`;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Entfernen";
    del.addEventListener("click", async () => {
      const s = await loadSettings();
      const next = (s.rules || []).filter((x) => x.host !== r.host);
      await saveSettings({ rules: next });
      renderRules(next);
    });
    row.append(label, del);
    el.rulesList.appendChild(row);
  }
}

el.project.addEventListener("change", () => {
  const id = Number(el.project.value);
  fillTasks(id);
});

el.btnLogin.addEventListener("click", () => {
  void openConnect();
});

el.btnLoginSettings.addEventListener("click", () => {
  void openConnect();
});

el.btnLoginFallback.addEventListener("click", async () => {
  fillSettingsForm(await loadSettings());
  el.manualFallback.open = true;
  showSettings(true);
  showError("");
});

el.btnSettings.addEventListener("click", async () => {
  fillSettingsForm(await loadSettings());
  showSettings(true);
  showError("");
});

el.btnBack.addEventListener("click", () => {
  void bootstrap();
});

el.btnSaveSettings.addEventListener("click", async () => {
  showError("");
  const current = await loadSettings();
  const baseUrl = el.baseUrl.value.trim().replace(/\/$/, "") || DEFAULT_APP_URL;
  const accountId = el.accountId.value.trim() || current.accountId;
  const workspaceSlug = el.workspaceSlug.value.trim() || current.workspaceSlug || "";
  const token = el.token.value.trim() || current.token;
  const idleMinutes = Math.min(60, Math.max(1, Number(el.idleMinutes.value) || 5));
  if (el.manualFallback.open && (!baseUrl || !accountId || !token)) {
    showError("Für die manuelle Anmeldung sind App-URL, Konto-ID und Token Pflicht.");
    return;
  }
  await saveSettings({ baseUrl, accountId, workspaceSlug, token, idleMinutes });
  const denyHosts = el.denyHosts.value
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/^www\./, ""))
    .filter(Boolean);
  await chrome.runtime.sendMessage({ type: "evaluateState" });
  const { withActivity } = await import("./session.js");
  await withActivity((s) => {
    s.denyHosts = denyHosts;
    return s;
  });
  try {
    const me = await fetchMe();
    const tz = ianaFromHarvestTimezone(me?.timezone);
    if (tz) await saveSettings({ timezone: tz });
    showSettings(false);
    await bootstrap();
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
  }
});

el.btnToggleTracking.addEventListener("click", async () => {
  const enabled = activity?.trackingEnabled === false;
  const res = await chrome.runtime.sendMessage({ type: "setTracking", enabled });
  activity = res?.activity ?? activity;
  renderActivity();
});

el.btnSyncNow.addEventListener("click", async () => {
  el.btnSyncNow.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: "flushSync" });
    const act = await chrome.runtime.sendMessage({ type: "getActivity" });
    activity = act?.activity ?? activity;
    renderActivity();
  } finally {
    el.btnSyncNow.disabled = false;
  }
});

el.btnStart.addEventListener("click", async () => {
  showError("");
  const projectId = Number(el.project.value);
  const taskId = Number(el.task.value);
  if (!projectId || !taskId) {
    showError("Projekt und Aufgabe wählen.");
    return;
  }
  el.btnStart.disabled = true;
  try {
    const settings = await loadSettings();
    const spentDate = todayInTimezone(settings.timezone || "Europe/Berlin");
    running = await startTimer({
      projectId,
      taskId,
      notes: el.notes.value.trim(),
      spentDate,
    });
    const p = projects.find((x) => x.id === projectId);
    const t = p?.taskAssignments.find((x) => x.id === taskId);
    await saveSettings({ lastProjectId: projectId, lastTaskId: taskId });
    renderRunning();
    chrome.runtime.sendMessage({ type: "refreshBadge" });
    void p;
    void t;
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
  } finally {
    el.btnStart.disabled = false;
  }
});

el.btnStop.addEventListener("click", async () => {
  if (!running?.id) return;
  showError("");
  el.btnStop.disabled = true;
  try {
    await stopTimer(running.id);
    running = null;
    renderRunning();
    chrome.runtime.sendMessage({ type: "refreshBadge" });
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
  } finally {
    el.btnStop.disabled = false;
  }
});

el.btnSaveRule.addEventListener("click", async () => {
  showError("");
  if (!tabHost) {
    showError("Keine Domain auf dem aktiven Tab.");
    return;
  }
  const projectId = Number(el.project.value);
  const taskId = Number(el.task.value) || undefined;
  if (!projectId) {
    showError("Zuerst ein Projekt wählen.");
    return;
  }
  const p = projects.find((x) => x.id === projectId);
  const t = p?.taskAssignments.find((x) => x.id === taskId);
  const settings = await loadSettings();
  const rules = [...(settings.rules || []).filter((r) => r.host !== tabHost), {
    host: tabHost,
    projectId,
    taskId,
    projectName: p ? (p.clientName ? `${p.clientName} · ${p.name}` : p.name) : String(projectId),
    taskName: t?.name,
  }];
  await saveSettings({ rules });
  el.ctxHint.textContent = `Regel: ${p?.name || projectId}`;
  el.ctxHint.classList.remove("hidden");
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.token || changes.accountId) void bootstrap();
});

void (async () => {
  await loadTabContext();
  await bootstrap();
})();
