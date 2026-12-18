import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mergeSegments, normalizeSegments, splitAtLocalMidnight, type RawSegment } from "@/domain/activity/segment";

const BATCH_MAX = 200;

export type IngestResult = {
  accepted: number;
  skipped: number;
  ids: string[];
};

/**
 * Upsert a batch of segments for the token's person. Idempotent on (member_id, client_segment_id).
 */
export async function ingestSegments(
  db: SupabaseClient,
  opts: { workspaceId: string; memberId: string; timezone: string; segments: RawSegment[] },
): Promise<IngestResult> {
  const raw = opts.segments.slice(0, BATCH_MAX);
  const normalized = normalizeSegments(raw);
  const split = normalized.flatMap((s) => splitAtLocalMidnight(s, opts.timezone));
  const merged = mergeSegments(split);
  if (merged.length === 0) return { accepted: 0, skipped: raw.length, ids: [] };

  const rows = merged.map((s) => ({
    workspace_id: opts.workspaceId,
    member_id: opts.memberId,
    client_segment_id: s.clientSegmentId,
    started_at: s.startedAt,
    ended_at: s.endedAt,
    host: s.host,
    url: s.url,
    title: s.title,
    client: s.client,
  }));

  const { data, error } = await db
    .from("activity_segments")
    .upsert(rows, { onConflict: "member_id,client_segment_id", ignoreDuplicates: false })
    .select("id");
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((r: { id: string }) => r.id);
  return { accepted: ids.length, skipped: Math.max(0, raw.length - merged.length), ids };
}

export type SegmentRow = {
  id: string;
  started_at: string;
  ended_at: string;
  host: string;
  url: string | null;
  title: string;
  client: string;
  client_segment_id: string;
  dismissed_at: string | null;
};

export async function listSegments(
  db: SupabaseClient,
  opts: { memberId: string; fromIso: string; toIso: string; includeDismissed?: boolean },
): Promise<SegmentRow[]> {
  let q = db
    .from("activity_segments")
    .select("id, started_at, ended_at, host, url, title, client, client_segment_id, dismissed_at")
    .eq("member_id", opts.memberId)
    .gte("started_at", opts.fromIso)
    .lte("started_at", opts.toIso)
    .order("started_at", { ascending: true })
    .limit(2000);
  if (!opts.includeDismissed) q = q.is("dismissed_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as SegmentRow[];
}
