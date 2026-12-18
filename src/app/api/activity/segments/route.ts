import { admitActivity, extensionCors, withActivityCaller } from "@/server/activity/auth";
import { ingestSegments, listSegments } from "@/server/activity/ingest";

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

/** POST { segments: [{ clientSegmentId, startedAt, endedAt, host, url?, title?, client? }] } */
export async function POST(request: Request): Promise<Response> {
  const cors = extensionCors(request);
  try {
    const auth = await admitActivity(request, true);
    if (!auth.ok) {
      const body = typeof auth.body === "string" ? auth.body : auth.body;
      if (typeof body === "string") {
        return new Response(body, { status: auth.status, headers: { "Content-Type": "text/plain", ...cors } });
      }
      return json(auth.status, body, cors);
    }
    const payload = (await request.json().catch(() => null)) as { segments?: unknown } | null;
    const list = Array.isArray(payload?.segments) ? payload!.segments : null;
    if (!list) return json(400, { error: "bad_request", message: "Send { segments: [...] }." }, cors);
    if (list.length > 200) return json(400, { error: "bad_request", message: "At most 200 segments per request." }, cors);

    const segments = list.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        clientSegmentId: String(r.clientSegmentId ?? r.client_segment_id ?? ""),
        startedAt: String(r.startedAt ?? r.started_at ?? ""),
        endedAt: String(r.endedAt ?? r.ended_at ?? ""),
        host: String(r.host ?? ""),
        url: r.url != null ? String(r.url) : null,
        title: r.title != null ? String(r.title) : "",
        client: r.client != null ? String(r.client) : "chrome-extension",
      };
    });

    const result = await withActivityCaller(auth, () =>
      ingestSegments(auth.db, {
        workspaceId: auth.id.workspace_id,
        memberId: auth.id.member_id,
        timezone: auth.timezone,
        segments,
      }),
    );
    return json(200, { ok: true, ...result }, cors);
  } catch (error) {
    console.error("activity ingest failed", error instanceof Error ? error.message : error);
    return json(500, { error: "Internal Server Error", message: "The request could not be handled. Try again." }, cors);
  }
}

/** GET ?from=ISO&to=ISO */
export async function GET(request: Request): Promise<Response> {
  const cors = extensionCors(request);
  try {
    const auth = await admitActivity(request, false);
    if (!auth.ok) {
      if (typeof auth.body === "string") {
        return new Response(auth.body, { status: auth.status, headers: { "Content-Type": "text/plain", ...cors } });
      }
      return json(auth.status, auth.body, cors);
    }
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (!from || !to) return json(400, { error: "bad_request", message: "Query from and to (ISO) are required." }, cors);

    const rows = await withActivityCaller(auth, () =>
      listSegments(auth.db, { memberId: auth.id.member_id, fromIso: from, toIso: to }),
    );
    return json(
      200,
      {
        segments: rows.map((r) => ({
          id: r.id,
          clientSegmentId: r.client_segment_id,
          startedAt: r.started_at,
          endedAt: r.ended_at,
          host: r.host,
          url: r.url,
          title: r.title,
          client: r.client,
          dismissedAt: r.dismissed_at,
        })),
      },
      cors,
    );
  } catch (error) {
    console.error("activity list failed", error instanceof Error ? error.message : error);
    return json(500, { error: "Internal Server Error", message: "The request could not be handled. Try again." }, cors);
  }
}
