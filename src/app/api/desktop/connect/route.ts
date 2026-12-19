import { authOrigin } from "@/lib/auth/request-origin";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { connectDesktop } from "@/server/desktop/connect";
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

/** POST { workspaceSlug?: string } with Authorization: Bearer <Supabase JWT>. */
export async function POST(request: Request): Promise<Response> {
  if (!limiter.take(callerIp(request))) {
    return json(429, { error: "too_many_requests", message: "Zu viele Versuche. Bitte eine Minute warten." });
  }
  try {
    const origin = authOrigin({
      headers: request.headers,
      nextUrl: { origin: new URL(request.url).origin },
    });
    const result = await connectDesktop(request, origin);
    if (!result.ok) {
      return json(result.status, {
        error: result.error,
        message: result.message,
        ...(result.workspaces ? { workspaces: result.workspaces } : {}),
      });
    }
    return json(200, {
      token: result.token,
      accountId: result.accountId,
      slug: result.slug,
      appUrl: result.appUrl,
    });
  } catch (error) {
    console.error("desktop connect failed", error instanceof Error ? error.message : error);
    return json(500, { error: "server_error", message: "Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen." });
  }
}
