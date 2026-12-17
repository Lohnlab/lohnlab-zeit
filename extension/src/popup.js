import {
  fetchMe,
  fetchProjects,
  fetchRunningTimer,
  startTimer,
  stopTimer,
  todayInTimezone,
} from "./api.js";
import { findRule, hostnameFromUrl, loadSettings, saveSettings } from "./storage.js";

/** @type {Awaited<ReturnType<typeof fetchProjects>>} */
let projects = [];
/** @type {Awaited<ReturnType<typeof fetchRunningTimer>>} */
let running = null;
let tabHost = "";
let tabTitle = "";
let tabUrl = "";
let elapsedTimer = null;

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const el = {
  error: $("error"),
  subtitle: $("subtitle"),
  main: $("view-main"),
  settings: $("view-settings"),
  ctxHost: $("ctx-host"),
  ctxTitle: $("ctx-title"),
  ctxHint: $("ctx-hint"),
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
  baseUrl: /** @type {HTMLInputElement} */ ($("baseUrl")),
  accountId: /** @type {HTMLInputElement} */ ($("accountId")),
  token: /** @type {HTMLInputElement} */ ($("token")),
  idleMinutes: /** @type {HTMLInputElement} */ ($("idleMinutes")),
  rulesList: $("rules-list"),
};

function showError(msg) {
  if (!msg) {
    el.error.classList.add("hidden");
    el.error.textContent = "";
    return;
  }
  el.error.textContent = msg;
  el.error.classList.remove("hidden");
}

function showSettings(on) {
  el.main.classList.toggle("hidden", on);
  el.settings.classList.toggle("hidden", !on);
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
  if (!settings.baseUrl || !settings.token || !settings.accountId) {
    showSettings(true);
    fillSettingsForm(settings);
    showError("Verbindung einrichten: App-URL, Konto-ID und Token.");
    return;
  }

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
    renderRunning();
    chrome.runtime.sendMessage({ type: "refreshBadge" });
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
    showSettings(true);
    fillSettingsForm(settings);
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
  el.baseUrl.value = settings.baseUrl || "";
  el.accountId.value = settings.accountId || "";
  el.token.value = settings.token || "";
  el.idleMinutes.value = String(settings.idleMinutes ?? 5);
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

el.btnSettings.addEventListener("click", async () => {
  fillSettingsForm(await loadSettings());
  showSettings(true);
  showError("");
});

el.btnBack.addEventListener("click", () => {
  showSettings(false);
  void bootstrap();
});

el.btnSaveSettings.addEventListener("click", async () => {
  showError("");
  const baseUrl = el.baseUrl.value.trim().replace(/\/$/, "");
  const accountId = el.accountId.value.trim();
  const token = el.token.value.trim();
  const idleMinutes = Math.min(60, Math.max(1, Number(el.idleMinutes.value) || 5));
  if (!baseUrl || !accountId || !token) {
    showError("App-URL, Konto-ID und Token sind Pflicht.");
    return;
  }
  await saveSettings({ baseUrl, accountId, token, idleMinutes });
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

void (async () => {
  await loadTabContext();
  await bootstrap();
})();
