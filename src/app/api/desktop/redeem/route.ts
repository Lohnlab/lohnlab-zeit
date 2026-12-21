import { createRateLimiter } from "@/server/assistant/rate-limit";
import { readDesktopTicket } from "@/server/desktop/ticket";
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

/** POST { ticket } from the Mac app. Returns the minted token once the ticket is valid. */
export async function POST(request: Request): Promise<Response> {
  if (!limiter.take(callerIp(request))) {
    return json(429, { error: "too_many_requests", message: "Zu viele Versuche. Bitte eine Minute warten." });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as { ticket?: unknown };
    const ticket = typeof body.ticket === "string" ? body.ticket : "";
    const payload = readDesktopTicket(ticket);
    if (!payload) {
      return json(401, { error: "unauthorized", message: "Die Anmeldung ist abgelaufen. Bitte erneut anmelden." });
    }
    return json(200, payload);
  } catch (error) {
    console.error("desktop redeem failed", error instanceof Error ? error.message : error);
    return json(500, { error: "server_error", message: "Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen." });
  }
}
