import { loadSettings } from "./storage.js";

const USER_AGENT = "LohnLab Zeit Chrome Extension (https://zeit.lohnlab.de)";

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [opts]
 */
export async function api(path, opts = {}) {
  const s = await loadSettings();
  if (!s.baseUrl?.trim() || !s.token?.trim() || !s.accountId?.trim()) {
    throw new Error("Bitte zuerst App-URL, Konto-ID und API-Token speichern.");
  }
  const base = s.baseUrl.replace(/\/$/, "");
  const url = `${base}/api/v2${path.startsWith("/") ? path : `/${path}`}`;
  const headers = {
    Authorization: `Bearer ${s.token.trim()}`,
    "Harvest-Account-Id": String(s.accountId).trim(),
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 200) };
  }
  if (!res.ok) {
    const msg =
      (data && (data.message || data.error_description || data.error)) ||
      `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

/** Today YYYY-MM-DD in the given IANA timezone. */
export function todayInTimezone(timeZone) {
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

export async function fetchMe() {
  return api("/users/me");
}

/** Projects the token person can book on. */
export async function fetchProjects() {
  const page = await api("/users/me/project_assignments?per_page=2000");
  const assignments = page?.project_assignments ?? [];
  /** @type {Map<number, { id: number, name: string, clientName: string, taskAssignments: { id: number, name: string }[] }>} */
  const byId = new Map();
  for (const a of assignments) {
    const p = a.project;
    if (!p?.id || a.is_active === false) continue;
    const tasks = (a.task_assignments ?? [])
      .filter((t) => t?.task?.id && t.is_active !== false)
      .map((t) => ({ id: t.task.id, name: t.task.name }));
    byId.set(p.id, {
      id: p.id,
      name: p.name,
      clientName: a.client?.name ?? "",
      taskAssignments: tasks,
    });
  }
  return [...byId.values()].sort((a, b) =>
    `${a.clientName} ${a.name}`.localeCompare(`${b.clientName} ${b.name}`, "de"),
  );
}

export async function fetchRunningTimer() {
  const page = await api("/time_entries?is_running=true&per_page=10");
  const list = page?.time_entries ?? [];
  return list.find((e) => e.is_running) ?? null;
}

/**
 * @param {{ projectId: number, taskId: number, notes: string, spentDate: string }} input
 */
export async function startTimer(input) {
  return api("/time_entries", {
    method: "POST",
    body: {
      project_id: input.projectId,
      task_id: input.taskId,
      spent_date: input.spentDate,
      notes: input.notes || null,
    },
  });
}

/** @param {number} timeEntryId */
export async function stopTimer(timeEntryId) {
  return api(`/time_entries/${timeEntryId}/stop`, { method: "PATCH", body: {} });
}
