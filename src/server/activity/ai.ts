import "server-only";
import { generateObject } from "ai";
import { z } from "zod";
import { zonedToUtc } from "@/domain/zoned";
import type { Membership } from "@/lib/session";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assistantModels } from "@/server/assistant/provider";
import { GATEWAY_OPTIONS } from "@/server/assistant/agents/shared";
import { loadPicker, type WorkspaceSettings } from "../time-data";
import { listSegments } from "./ingest";

type Ctx = { membership: Membership; supabase: SupabaseClient; workspace: WorkspaceSettings };

const blockSchema = z.object({
  host: z.string(),
  title: z.string(),
  note: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  minutes: z.number().int().min(1).max(480),
  projectId: z.string().nullable(),
  taskId: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  segmentIds: z.array(z.string()),
});

/**
 * Ask the model to group the day's browser segments into billable-looking blocks.
 * Writes pending rows into activity_suggestions (origin=ai). Returns how many were inserted.
 */
export async function runActivityAiBatch(ctx: Ctx, day: string): Promise<number> {
  const me = ctx.membership.memberId;
  const tz = ctx.workspace.timezone;
  const fromIso = zonedToUtc(day, 0, tz);
  const toIso = zonedToUtc(day, 24 * 60, tz);
  const segments = await listSegments(ctx.supabase, { memberId: me, fromIso, toIso });
  if (segments.length === 0) return 0;

  const picker = await loadPicker(ctx.supabase, ctx.membership.workspaceId, me);
  const catalog = picker.projects.slice(0, 80).map((p) => ({
    projectId: p.id,
    project: p.name,
    client: p.clientName,
    hubspot: p.hubspotSearch ?? null,
    tasks: p.tasks.slice(0, 20).map((t) => ({ taskId: t.id, name: t.name })),
  }));

  const compact = segments.slice(0, 120).map((s) => ({
    id: s.id,
    host: s.host,
    title: s.title.slice(0, 80),
    startedAt: s.started_at,
    endedAt: s.ended_at,
    minutes: Math.max(1, Math.round((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60_000)),
  }));

  const models = assistantModels();
  let blocks: z.infer<typeof blockSchema>[] = [];
  try {
    const result = await generateObject({
      model: models.router,
      ...GATEWAY_OPTIONS,
      temperature: 0,
      schema: z.object({ blocks: z.array(blockSchema).max(40) }),
      prompt: `You structure browser activity into time-entry suggestions for a German project time tracker (LohnLab Zeit).
Day: ${day} (timezone ${tz}).
Only use projectId/taskId from the catalog, or null when unsure.
Merge consecutive visits to the same customer/topic. Ignore noise (login pages, about:blank, web stores).

Catalog:
${JSON.stringify(catalog)}

Segments:
${JSON.stringify(compact)}`,
    });
    blocks = result.object.blocks ?? [];
  } catch (error) {
    console.error("activity AI batch failed", error instanceof Error ? error.message : error);
    return 0;
  }

  const usable = new Set<string>();
  for (const p of picker.projects) {
    for (const t of p.tasks) usable.add(`${p.id}|${t.id}`);
  }

  let created = 0;
  for (const b of blocks) {
    const startMs = Date.parse(b.startsAt);
    const endMs = Date.parse(b.endsAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    let projectId = b.projectId;
    let taskId = b.taskId;
    if (projectId && taskId && !usable.has(`${projectId}|${taskId}`)) {
      projectId = null;
      taskId = null;
    }
    const { error } = await ctx.supabase.from("activity_suggestions").insert({
      workspace_id: ctx.membership.workspaceId,
      member_id: me,
      entry_date: day,
      starts_at: new Date(startMs).toISOString(),
      ends_at: new Date(endMs).toISOString(),
      minutes: b.minutes,
      host: (b.host || "").slice(0, 253),
      title: (b.title || b.host || "").slice(0, 300),
      note: (b.note || "").slice(0, 2000),
      project_id: projectId,
      task_id: taskId,
      segment_ids: b.segmentIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 50),
      confidence: b.confidence,
      origin: "ai",
      status: "pending",
    });
    if (!error) created += 1;
  }
  return created;
}
