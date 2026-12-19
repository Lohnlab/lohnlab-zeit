import { api } from "./api.js";
import { withActivity } from "./session.js";

const BATCH = 40;

/** Flush queued segments to POST /api/activity/segments. */
export async function flushQueue() {
  let batch = [];
  await withActivity((s) => {
    if (!s.queue.length) return s;
    batch = s.queue.slice(0, BATCH);
    s.syncing = true;
    s.lastError = null;
    return s;
  });
  if (!batch.length) {
    await withActivity((s) => {
      s.syncing = false;
      return s;
    });
    return { ok: true, sent: 0 };
  }

  try {
    await apiActivity("/activity/segments", {
      method: "POST",
      body: {
        segments: batch.map((seg) => ({
          clientSegmentId: seg.clientSegmentId,
          startedAt: seg.startedAt,
          endedAt: seg.endedAt,
          host: seg.host,
          url: seg.url,
          title: seg.title,
          client: seg.client || "chrome-extension",
        })),
      },
    });
    await withActivity((s) => {
      const ids = new Set(batch.map((b) => b.clientSegmentId));
      s.queue = s.queue.filter((q) => !ids.has(q.clientSegmentId));
      s.syncing = false;
      s.lastError = null;
      return s;
    });
    return { ok: true, sent: batch.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await withActivity((s) => {
      s.syncing = false;
      s.lastError = msg.slice(0, 200);
      return s;
    });
    return { ok: false, error: msg };
  }
}

/**
 * Activity API uses /api/activity (not Harvest /api/v2). Same auth headers.
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [opts]
 */
async function apiActivity(path, opts = {}) {
  const { loadSettings } = await import("./storage.js");
  const s = await loadSettings();
  if (!s.baseUrl?.trim() || !s.token?.trim() || !s.accountId?.trim()) {
    throw new Error("Bitte zuerst App-URL, Konto-ID und API-Token speichern.");
  }
  const base = s.baseUrl.replace(/\/$/, "");
  const url = `${base}/api${path.startsWith("/") ? path : `/${path}`}`;
  const headers = {
    Authorization: `Bearer ${s.token.trim()}`,
    "Harvest-Account-Id": String(s.accountId).trim(),
    "User-Agent": "LohnLab Zeit Chrome Extension (https://zeit.lohnlab.de)",
    Accept: "application/json",
    "Content-Type": "application/json",
  };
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
    const msg = (data && (data.message || data.error_description || data.error)) || `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

void api;
