"use server";

import { dateInZone } from "@/domain/activity/segment";
import { suggestionsFromSegments, type ActivityRule } from "@/domain/activity/suggest";
import { DAY_MINUTES } from "@/domain/duration";
import { addDays, isIsoDate, utcToZoned, zonedToUtc } from "@/domain/zoned";
import type { Membership } from "@/lib/session";
import { createServerSupabase } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refuseDemo } from "@/server/demo/guard";
import { isUuid } from "../entry-rules";
import { writeEntry } from "../entry-write";
import { loadPicker, loadWorkspace, membershipFor, type WorkspaceSettings } from "../time-data";
import type { Entry, Result } from "../time-types";
import { listSegments } from "./ingest";
import { runActivityAiBatch } from "./ai";

const NO_ACCESS = "You are not a member of this workspace.";
const NOTE_MAX = 2000;
const MAX_ITEMS = 60;

type Ctx = { membership: Membership; supabase: SupabaseClient; workspace: WorkspaceSettings };

async function context(slug: string): Promise<Ctx | null> {
  if (typeof slug !== "string") return null;
  const membership = await membershipFor(slug);
  if (!membership) return null;
  const supabase = await createServerSupabase();
  const workspace = await loadWorkspace(supabase, membership.workspaceId);
  return { membership, supabase, workspace };
}

export type ActivitySuggestionView = {
  key: string;
  suggestionId: string | null;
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
  projectId: string | null;
  taskId: string | null;
  confidence: "high" | "medium" | "low";
  origin: "rules" | "ai";
};

export type ActivityData = {
  suggestions: ActivitySuggestionView[];
  segmentCount: number;
  trackedMinutes: number;
  clients: string[];
};

type RuleRow = {
  id: string;
  match_kind: string;
  match_value: string;
  project_id: string | null;
  task_id: string | null;
  note_template: string | null;
  hidden: boolean;
};

function toRule(r: RuleRow): ActivityRule {
  return {
    id: r.id,
    kind: "host",
    value: r.match_value.toLowerCase(),
    projectId: r.project_id,
    taskId: r.task_id,
    noteTemplate: r.note_template,
    hidden: r.hidden,
  };
}

/** Load activity suggestions for the visible range (own member only). Counts follow `day` when set. */
export async function getActivityData(slug: string, from: string, to: string, day?: string): Promise<Result<ActivityData>> {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return { ok: false, error: "Choose a date range." };
  if (day !== undefined && !isIsoDate(day)) return { ok: false, error: "Choose a date." };
  const ctx = await context(slug);
  if (!ctx) return { ok: false, error: NO_ACCESS };
  const me = ctx.membership.memberId;
  const tz = ctx.workspace.timezone;
  const fromIso = zonedToUtc(from, 0, tz);
  const toIso = zonedToUtc(addDays(to, 1), 0, tz);

  const [segments, rulesRes, entriesRes, storedSug, picker] = await Promise.all([
    listSegments(ctx.supabase, { memberId: me, fromIso, toIso }),
    ctx.supabase.from("activity_rules").select("id, match_kind, match_value, project_id, task_id, note_template, hidden").eq("member_id", me),
    ctx.supabase
      .from("time_entries")
      .select("id, entry_date, minutes, starts_at, ends_at, activity_suggestion_id")
      .eq("member_id", me)
      .gte("entry_date", from)
      .lte("entry_date", to),
    ctx.supabase
      .from("activity_suggestions")
      .select("id, entry_date, starts_at, ends_at, minutes, host, title, note, project_id, task_id, segment_ids, confidence, origin, status")
      .eq("member_id", me)
      .eq("status", "pending")
      .gte("entry_date", from)
      .lte("entry_date", to),
    loadPicker(ctx.supabase, ctx.membership.workspaceId, ctx.membership.memberId),
  ]);

  const rules = ((rulesRes.data ?? []) as RuleRow[]).map(toRule);
  const usableSet = new Set<string>();
  for (const p of picker.projects) {
    for (const t of p.tasks) usableSet.add(`${p.id}|${t.id}`);
  }
  const usable = (projectId: string, taskId: string) => usableSet.has(`${projectId}|${taskId}`);

  const entries = ((entriesRes.data ?? []) as Array<{
    id: string;
    entry_date: string;
    minutes: number;
    starts_at: string | null;
    ends_at: string | null;
    activity_suggestion_id: string | null;
  }>).map((e) => {
    const start = e.starts_at ? utcToZoned(e.starts_at, tz).minutes : null;
    const end = e.ends_at ? utcToZoned(e.ends_at, tz).minutes : null;
    return {
      id: e.id,
      entryDate: e.entry_date,
      start,
      end,
      minutes: e.minutes,
      activitySuggestionId: e.activity_suggestion_id,
    };
  });

  const clean = segments.map((s) => ({
    id: s.id,
    clientSegmentId: s.client_segment_id,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    host: s.host,
    url: s.url,
    title: s.title,
    client: s.client,
    durationMs: Date.parse(s.ended_at) - Date.parse(s.started_at),
  }));

  const fromRules = suggestionsFromSegments({
    segments: clean,
    entries,
    rules,
    timezone: tz,
    from,
    to,
    usable,
  });

  const views: ActivitySuggestionView[] = fromRules.map((s) => ({
    key: s.key,
    suggestionId: null,
    segmentIds: s.segmentIds,
    host: s.host,
    title: s.title,
    date: s.date,
    start: s.start,
    end: s.end,
    minutes: s.minutes,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    note: s.note,
    projectId: s.rule?.projectId ?? null,
    taskId: s.rule?.taskId ?? null,
    confidence: s.confidence,
    origin: "rules",
  }));

  for (const row of (storedSug.data ?? []) as Array<{
    id: string;
    entry_date: string;
    starts_at: string;
    ends_at: string;
    minutes: number;
    host: string;
    title: string;
    note: string;
    project_id: string | null;
    task_id: string | null;
    segment_ids: string[];
    confidence: "high" | "medium" | "low";
    origin: "rules" | "ai";
  }>) {
    if (row.project_id && row.task_id && !usable(row.project_id, row.task_id)) continue;
    const startZ = utcToZoned(row.starts_at, tz);
    views.push({
      key: `sug:${row.id}`,
      suggestionId: row.id,
      segmentIds: row.segment_ids ?? [],
      host: row.host,
      title: row.title,
      date: row.entry_date,
      start: startZ.minutes,
      end: startZ.minutes + row.minutes,
      minutes: row.minutes,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      note: row.note,
      projectId: row.project_id,
      taskId: row.task_id,
      confidence: row.confidence,
      origin: row.origin,
    });
  }

  const counted = day ? clean.filter((s) => dateInZone(s.startedAt, tz) === day) : clean;
  const trackedMinutes = Math.round(counted.reduce((n, s) => n + s.durationMs, 0) / 60_000);
  const clients = [...new Set(counted.map((s) => s.client).filter(Boolean))];
  return { ok: true, suggestions: views, segmentCount: counted.length, trackedMinutes, clients };
}

export type LogActivityItem = {
  key: string;
  projectId: string;
  taskId: string;
  minutes?: number;
  note?: string;
  startsAt: string;
  endsAt: string;
  segmentIds?: string[];
  suggestionId?: string | null;
  rememberHost?: string | null;
};

export async function logActivitySuggestions(
  slug: string,
  items: LogActivityItem[],
): Promise<Result<{ results: Array<{ key: string; ok: true; entry: Entry } | { key: string; ok: false; error: string }> }>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    return { ok: false, error: "Choose the browser blocks to log." };
  }
  const ctx = await context(slug);
  if (!ctx) return { ok: false, error: NO_ACCESS };
  const me = ctx.membership.memberId;
  const tz = ctx.workspace.timezone;
  const results: Array<{ key: string; ok: true; entry: Entry } | { key: string; ok: false; error: string }> = [];

  for (const item of items) {
    const key = String(item?.key ?? "");
    const refuse = (error: string) => results.push({ key, ok: false, error });
    if (!item || !isUuid(item.projectId) || !isUuid(item.taskId)) {
      refuse("Choose a project and task.");
      continue;
    }
    const startMs = Date.parse(item.startsAt);
    const endMs = Date.parse(item.endsAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      refuse("This activity block is invalid.");
      continue;
    }
    const z = utcToZoned(item.startsAt, tz);
    const entryDate = z.date;
    const minutes =
      item.minutes === undefined
        ? Math.max(1, Math.round((endMs - startMs) / 60_000))
        : Number(item.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > DAY_MINUTES) {
      refuse("Enter a duration from 0:01 to 24:00.");
      continue;
    }
    const start = Math.round(z.minutes / 5) * 5;
    if (start + minutes > DAY_MINUTES) {
      refuse("The entry must end by midnight. Choose a shorter duration.");
      continue;
    }
    const startsAt = zonedToUtc(entryDate, start, tz);
    const endsAt = zonedToUtc(entryDate, start + minutes, tz);
    const note = typeof item.note === "string" ? item.note.trim().slice(0, NOTE_MAX) : "";

    let suggestionId = item.suggestionId && isUuid(item.suggestionId) ? item.suggestionId : null;
    if (!suggestionId) {
      const { data: created, error: createError } = await ctx.supabase
        .from("activity_suggestions")
        .insert({
          workspace_id: ctx.membership.workspaceId,
          member_id: me,
          entry_date: entryDate,
          starts_at: item.startsAt,
          ends_at: item.endsAt,
          minutes,
          host: item.rememberHost ?? "",
          title: note.slice(0, 300),
          note,
          project_id: item.projectId,
          task_id: item.taskId,
          segment_ids: item.segmentIds ?? [],
          confidence: "high",
          origin: "rules",
          status: "pending",
        })
        .select("id")
        .maybeSingle();
      if (createError || !created) {
        refuse("The activity could not be prepared. Try again.");
        continue;
      }
      suggestionId = created.id as string;
    }

    const res = await writeEntry(
      ctx,
      { memberId: me, projectId: item.projectId, taskId: item.taskId, entryDate, minutes, note, startsAt, endsAt },
      "activity",
      undefined,
      { suggestionId },
    );
    if (!res.ok) {
      refuse(res.error);
      continue;
    }
    await ctx.supabase.from("activity_suggestions").update({ status: "accepted", project_id: item.projectId, task_id: item.taskId }).eq("id", suggestionId).eq("member_id", me);
    const segIds = item.segmentIds?.filter(isUuid) ?? [];
    if (segIds.length) {
      await ctx.supabase
        .from("activity_segments")
        .update({ dismissed_at: new Date().toISOString() })
        .eq("member_id", me)
        .in("id", segIds);
    }
    if (item.rememberHost) {
      await upsertHostRule(ctx, item.rememberHost, item.projectId, item.taskId, false);
    }
    results.push({ key, ok: true, entry: res.entry });
  }
  return { ok: true, results };
}

export async function dismissActivitySuggestion(
  slug: string,
  input: { suggestionId?: string | null; segmentIds?: string[]; host?: string; hideHost?: boolean },
): Promise<Result<object>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const ctx = await context(slug);
  if (!ctx) return { ok: false, error: NO_ACCESS };
  const me = ctx.membership.memberId;
  if (input.suggestionId && isUuid(input.suggestionId)) {
    await ctx.supabase.from("activity_suggestions").update({ status: "dismissed" }).eq("id", input.suggestionId).eq("member_id", me);
  }
  const segIds = input.segmentIds?.filter(isUuid) ?? [];
  if (segIds.length) {
    await ctx.supabase.from("activity_segments").update({ dismissed_at: new Date().toISOString() }).eq("member_id", me).in("id", segIds);
  }
  if (input.hideHost && input.host) {
    await upsertHostRule(ctx, input.host, null, null, true);
  }
  return { ok: true };
}

export async function saveActivityHostRule(
  slug: string,
  input: { host: string; projectId: string; taskId: string },
): Promise<Result<object>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  const ctx = await context(slug);
  if (!ctx) return { ok: false, error: NO_ACCESS };
  if (!input.host || !isUuid(input.projectId) || !isUuid(input.taskId)) {
    return { ok: false, error: "Choose a project and task." };
  }
  await upsertHostRule(ctx, input.host, input.projectId, input.taskId, false);
  return { ok: true };
}

async function upsertHostRule(
  ctx: Ctx,
  host: string,
  projectId: string | null,
  taskId: string | null,
  hidden: boolean,
): Promise<void> {
  const value = host.toLowerCase().replace(/^www\./, "").slice(0, 253);
  if (!value) return;
  await ctx.supabase.from("activity_rules").upsert(
    {
      member_id: ctx.membership.memberId,
      workspace_id: ctx.membership.workspaceId,
      match_kind: "host",
      match_value: value,
      project_id: hidden ? null : projectId,
      task_id: hidden ? null : taskId,
      hidden,
      last_used_at: new Date().toISOString(),
      uses: 1,
    },
    { onConflict: "member_id,match_kind,match_value" },
  );
}

/** Run the AI batch for one day (on demand). */
export async function summarizeActivityDay(slug: string, day: string): Promise<Result<{ created: number }>> {
  const demo = await refuseDemo();
  if (demo) return demo;
  if (!isIsoDate(day)) return { ok: false, error: "Choose a day." };
  const ctx = await context(slug);
  if (!ctx) return { ok: false, error: NO_ACCESS };
  const created = await runActivityAiBatch(ctx, day);
  return { ok: true, created };
}
