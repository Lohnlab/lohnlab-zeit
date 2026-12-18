/**
 * Build entry suggestions from activity segments and host rules. Pure: overlaps with existing
 * entries hide a block; hidden hosts are skipped; durations round like calendar suggestions.
 */

import { dateInZone, type CleanSegment } from "./segment";

export const ROUND_TO = 5;
export const MAX_BLOCK_MINUTES = 480;

export type ActivityRule = {
  id: string;
  kind: "host";
  value: string;
  projectId: string | null;
  taskId: string | null;
  noteTemplate: string | null;
  hidden: boolean;
};

export type ActivityEntry = {
  id: string;
  entryDate: string;
  start: number | null;
  end: number | null;
  minutes: number;
  activitySuggestionId: string | null;
};

export type ActivitySuggestion = {
  key: string;
  segmentIds: string[];
  host: string;
  title: string;
  date: string;
  start: number;
  end: number;
  minutes: number;
  startsAt: string;
  endsAt: string;
  note: string;
  rule: { id: string; projectId: string; taskId: string } | null;
  confidence: "high" | "medium" | "low";
  origin: "rules" | "ai";
};

export function roundMinutes(minutes: number): number {
  return Math.max(ROUND_TO, Math.round(minutes / ROUND_TO) * ROUND_TO);
}

function minutesAfterMidnight(iso: string, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(iso));
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    const d = new Date(iso);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function findHostRule(rules: ActivityRule[], host: string): ActivityRule | null {
  const exact = rules.find((r) => r.value === host);
  if (exact) return exact;
  return rules.find((r) => host === r.value || host.endsWith(`.${r.value}`)) ?? null;
}

/**
 * Merge contiguous same-host segments (already cleaned) into suggestion blocks for a date range.
 */
export function suggestionsFromSegments(input: {
  segments: Array<CleanSegment & { id?: string }>;
  entries: ActivityEntry[];
  rules: ActivityRule[];
  timezone: string;
  from: string;
  to: string;
  usable: (projectId: string, taskId: string) => boolean;
  /** Accepted suggestion ids already linked to an entry. */
  acceptedSuggestionIds?: Set<string>;
}): ActivitySuggestion[] {
  const hidden = new Set(input.rules.filter((r) => r.hidden).map((r) => r.value.toLowerCase()));
  const byDayEntries = new Map<string, ActivityEntry[]>();
  for (const e of input.entries) {
    const list = byDayEntries.get(e.entryDate) ?? [];
    list.push(e);
    byDayEntries.set(e.entryDate, list);
  }

  const sorted = [...input.segments].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  type Block = {
    segmentIds: string[];
    host: string;
    title: string;
    startsAt: string;
    endsAt: string;
  };
  const blocks: Block[] = [];
  for (const s of sorted) {
    const day = dateInZone(s.startedAt, input.timezone);
    if (day < input.from || day > input.to) continue;
    if (hidden.has(s.host) || [...hidden].some((h) => s.host === h || s.host.endsWith(`.${h}`))) continue;
    const prev = blocks[blocks.length - 1];
    const gap = prev ? Date.parse(s.startedAt) - Date.parse(prev.endsAt) : Infinity;
    if (prev && prev.host === s.host && gap <= 10_000) {
      prev.endsAt = s.endedAt > prev.endsAt ? s.endedAt : prev.endsAt;
      if (s.title) prev.title = s.title;
      if (s.id) prev.segmentIds.push(s.id);
      else prev.segmentIds.push(s.clientSegmentId);
      continue;
    }
    blocks.push({
      segmentIds: [s.id ?? s.clientSegmentId],
      host: s.host,
      title: s.title || s.host,
      startsAt: s.startedAt,
      endsAt: s.endedAt,
    });
  }

  const out: ActivitySuggestion[] = [];
  for (const b of blocks) {
    const date = dateInZone(b.startsAt, input.timezone);
    const start = minutesAfterMidnight(b.startsAt, input.timezone);
    const endRaw = minutesAfterMidnight(b.endsAt, input.timezone);
    const end = endRaw > start ? endRaw : start + 1;
    const eventMinutes = Math.max(1, Math.round((Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60_000));
    if (eventMinutes > MAX_BLOCK_MINUTES) continue;
    const minutes = roundMinutes(eventMinutes);

    const dayEntries = byDayEntries.get(date) ?? [];
    const half = eventMinutes / 2;
    const covered = dayEntries.some((e) => {
      if (e.start === null || e.end === null) return e.minutes >= half;
      return overlap(start, end, e.start, e.end) >= half;
    });
    if (covered) continue;

    const ruleRow = findHostRule(input.rules, b.host);
    let rule: ActivitySuggestion["rule"] = null;
    let confidence: ActivitySuggestion["confidence"] = "low";
    if (ruleRow && !ruleRow.hidden && ruleRow.projectId && ruleRow.taskId && input.usable(ruleRow.projectId, ruleRow.taskId)) {
      rule = { id: ruleRow.id, projectId: ruleRow.projectId, taskId: ruleRow.taskId };
      confidence = "high";
    }

    const note =
      (ruleRow?.noteTemplate && ruleRow.noteTemplate.trim()) ||
      (b.title ? `${b.host}: ${b.title}`.slice(0, 200) : b.host);

    out.push({
      key: `${b.host}|${b.startsAt}|${b.endsAt}`,
      segmentIds: b.segmentIds,
      host: b.host,
      title: b.title,
      date,
      start,
      end: start + minutes,
      minutes,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      note,
      rule,
      confidence,
      origin: "rules",
    });
  }
  return out;
}
