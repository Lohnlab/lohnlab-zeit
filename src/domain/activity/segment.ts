/**
 * Pure helpers for browser activity segments: merge short gaps, drop tiny spans, split at local
 * midnight. Used by the extension sync path (server-side cleanup) and by suggestion building.
 */

export const DEFAULT_MIN_SEGMENT_MS = 15_000;
export const DEFAULT_SWITCH_TOLERANCE_MS = 10_000;
export const SLEEP_GAP_MS = 5 * 60_000;
export const TITLE_MAX = 300;

export type RawSegment = {
  clientSegmentId: string;
  startedAt: string;
  endedAt: string;
  host: string;
  url?: string | null;
  title?: string | null;
  client?: string;
};

export type CleanSegment = {
  clientSegmentId: string;
  startedAt: string;
  endedAt: string;
  host: string;
  url: string | null;
  title: string;
  client: string;
  durationMs: number;
};

export function truncateTitle(title: string | null | undefined): string {
  const t = (title ?? "").replace(/\s+/g, " ").trim();
  return t.length <= TITLE_MAX ? t : t.slice(0, TITLE_MAX);
}

export function hostnameFromUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Drop invalid rows, normalize host/title, enforce endedAt > startedAt. */
export function normalizeSegments(raw: RawSegment[]): CleanSegment[] {
  const out: CleanSegment[] = [];
  for (const r of raw) {
    const started = Date.parse(r.startedAt);
    const ended = Date.parse(r.endedAt);
    if (!Number.isFinite(started) || !Number.isFinite(ended) || ended <= started) continue;
    const host = (r.host || hostnameFromUrl(r.url) || "").toLowerCase().replace(/^www\./, "");
    if (!host || host.length > 253) continue;
    if (!r.clientSegmentId || r.clientSegmentId.length < 8 || r.clientSegmentId.length > 64) continue;
    out.push({
      clientSegmentId: r.clientSegmentId,
      startedAt: new Date(started).toISOString(),
      endedAt: new Date(ended).toISOString(),
      host,
      url: r.url && r.url.length <= 2048 ? r.url : null,
      title: truncateTitle(r.title),
      client: (r.client || "chrome-extension").slice(0, 64),
      durationMs: ended - started,
    });
  }
  return out;
}

/**
 * Merge consecutive same-host segments when the gap is within switchToleranceMs.
 * Drops spans shorter than minSegmentMs after merge.
 */
export function mergeSegments(
  segments: CleanSegment[],
  opts: { minSegmentMs?: number; switchToleranceMs?: number } = {},
): CleanSegment[] {
  const minMs = opts.minSegmentMs ?? DEFAULT_MIN_SEGMENT_MS;
  const tol = opts.switchToleranceMs ?? DEFAULT_SWITCH_TOLERANCE_MS;
  const sorted = [...segments].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const merged: CleanSegment[] = [];
  for (const s of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.host === s.host &&
      Date.parse(s.startedAt) - Date.parse(prev.endedAt) <= tol
    ) {
      prev.endedAt = s.endedAt > prev.endedAt ? s.endedAt : prev.endedAt;
      prev.durationMs = Date.parse(prev.endedAt) - Date.parse(prev.startedAt);
      if (s.title && s.title.length > prev.title.length) prev.title = s.title;
      if (s.url) prev.url = s.url;
      continue;
    }
    merged.push({ ...s });
  }
  return merged.filter((s) => s.durationMs >= minMs);
}

/** Local calendar date YYYY-MM-DD for an instant in a timezone. */
export function dateInZone(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(iso));
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    return `${y}-${m}-${d}`;
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * When a span crosses local midnight, split into one segment per local day.
 * clientSegmentId gets a `:0`, `:1`, … suffix for parts after the first.
 */
export function splitAtLocalMidnight(segment: CleanSegment, timeZone: string): CleanSegment[] {
  const startMs = Date.parse(segment.startedAt);
  const endMs = Date.parse(segment.endedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];

  const parts: CleanSegment[] = [];
  let cursor = startMs;
  let part = 0;
  while (cursor < endMs) {
    const day = dateInZone(new Date(cursor).toISOString(), timeZone);
    // Next local midnight: walk hour by hour until the date changes (DST-safe enough for this use).
    let next = cursor + 60_000;
    while (next < endMs && dateInZone(new Date(next).toISOString(), timeZone) === day) {
      next += 60_000;
    }
    if (dateInZone(new Date(next).toISOString(), timeZone) === day) next = endMs;
    const sliceEnd = Math.min(endMs, next);
    if (sliceEnd > cursor) {
      parts.push({
        ...segment,
        clientSegmentId: part === 0 ? segment.clientSegmentId : `${segment.clientSegmentId}:${part}`.slice(0, 64),
        startedAt: new Date(cursor).toISOString(),
        endedAt: new Date(sliceEnd).toISOString(),
        durationMs: sliceEnd - cursor,
      });
      part += 1;
    }
    cursor = sliceEnd;
  }
  return parts;
}

/** True when the gap between commits looks like the machine slept (do not credit as browsing). */
export function isSleepGap(lastCommitMs: number, nowMs: number, sleepGapMs = SLEEP_GAP_MS): boolean {
  return nowMs - lastCommitMs > sleepGapMs;
}
