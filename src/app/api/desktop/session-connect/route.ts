import { authOrigin } from "@/lib/auth/request-origin";
import { getSession } from "@/lib/session";
import { createAccountSupabase } from "@/lib/supabase/server";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { DESKTOP_TOKEN_NAME, mintCompanionToken } from "@/server/desktop/connect";
import { mintDesktopTicket } from "@/server/desktop/ticket";
import { callerIp } from "@/server/oauth/http";

export const instant = false;

const limiter = createRateLimiter(20, 60_000);
const JSON_TYPE = "application/json; charset=utf-8";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": JSON_TYPE, "Cache-Control": "no-store" },
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const expected = authOrigin({
    headers: request.headers,
    nextUrl: { origin: new URL(request.url).origin },
  });
  try {
    return new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}

/** POST { workspaceSlug?: string } with the signed-in cookie session. Mints a Mac token and returns a short ticket. */
export async function POST(request: Request): Promise<Response> {
  if (!limiter.take(callerIp(request))) {
    return json(429, { error: "too_many_requests", message: "Zu viele Versuche. Bitte eine Minute warten." });
  }
  if (!sameOrigin(request)) {
    return json(403, { error: "forbidden", message: "Die Anfrage kommt nicht von LohnLab Zeit." });
  }
  try {
    const session = await getSession();
    if (!session || session.demo) {
      return json(401, { error: "unauthorized", message: "Bitte zuerst anmelden." });
    }
    const origin = authOrigin({
      headers: request.headers,
      nextUrl: { origin: new URL(request.url).origin },
    });
    const body = (await request.json().catch(() => ({}))) as { workspaceSlug?: unknown };
    const wanted = typeof body.workspaceSlug === "string" ? body.workspaceSlug : "";
    const db = await createAccountSupabase();
    const result = await mintCompanionToken(db, session.userId, origin, DESKTOP_TOKEN_NAME, wanted);
    if (!result.ok) {
      return json(result.status, {
        error: result.error,
        message: result.message,
        ...(result.workspaces ? { workspaces: result.workspaces } : {}),
      });
    }
    const ticket = mintDesktopTicket({
      token: result.token,
      accountId: result.accountId,
      slug: result.slug,
      appUrl: result.appUrl,
    });
    if (!ticket) {
      return json(500, { error: "server_error", message: "Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen." });
    }
    return json(200, { ticket, slug: result.slug });
  } catch (error) {
    console.error("desktop session connect failed", error instanceof Error ? error.message : error);
    return json(500, { error: "server_error", message: "Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen." });
  }
}
