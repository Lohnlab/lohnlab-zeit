import { admitActivity, extensionCors, withActivityCaller } from "@/server/activity/auth";
import { buildActivityBriefing, type BriefingSegment } from "@/server/activity/briefing";

export const maxDuration = 60;

const JSON_TYPE = "application/json; charset=utf-8";

function json(status: number, body: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": JSON_TYPE, "Cache-Control": "no-store", ...cors },
  });
}

export async function OPTIONS(request: Request): Promise<Response> {
  const cors = extensionCors(request);
  if (!cors["Access-Control-Allow-Origin"]) return new Response(null, { status: 204 });
  return new Response(null, { status: 204, headers: cors });
}

/**
 * POST { segments: [...], locale?: "de" }
 * Read-only theme briefing for the desktop Zwischenstand. Auth: same activity token (time:write).
 */
export async function POST(request: Request): Promise<Response> {
  const cors = extensionCors(request);
  try {
    // Desktop tokens typically have time:write; reuse that scope for this read-only summary.
    const auth = await admitActivity(request, true);
    if (!auth.ok) {
      if (typeof auth.body === "string") {
        return new Response(auth.body, { status: auth.status, headers: { "Content-Type": "text/plain", ...cors } });
      }
      return json(auth.status, auth.body, cors);
    }

    const payload = (await request.json().catch(() => null)) as {
      segments?: unknown;
      locale?: unknown;
    } | null;
    const list = Array.isArray(payload?.segments) ? payload!.segments : null;
    if (!list) return json(400, { error: "bad_request", message: "Send { segments: [...] }." }, cors);
    if (list.length > 100) return json(400, { error: "bad_request", message: "At most 100 segments." }, cors);

    const segments: BriefingSegment[] = list.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        clientSegmentId: String(r.clientSegmentId ?? r.client_segment_id ?? ""),
        startedAt: String(r.startedAt ?? r.started_at ?? ""),
        endedAt: String(r.endedAt ?? r.ended_at ?? ""),
        host: String(r.host ?? ""),
        title: r.title != null ? String(r.title) : "",
        url: r.url != null ? String(r.url) : null,
        appName: r.appName != null ? String(r.appName) : r.app_name != null ? String(r.app_name) : null,
        contextKey: r.contextKey != null ? String(r.contextKey) : r.context_key != null ? String(r.context_key) : null,
      };
    });

    const locale = typeof payload?.locale === "string" ? payload.locale : "de";
    const result = await withActivityCaller(auth, () =>
      buildActivityBriefing({
        supabase: auth.db,
        workspaceId: auth.id.workspace_id,
        memberId: auth.id.member_id,
        segments,
        locale,
      }),
    );
    return json(200, { ok: true, ...result }, cors);
  } catch (error) {
    console.error("activity briefing", error);
    return json(500, { error: "server_error", message: "Briefing failed." }, cors);
  }
}
