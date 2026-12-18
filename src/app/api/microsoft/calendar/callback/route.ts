import { NextResponse, type NextRequest } from "next/server";
import { createServiceSupabase } from "@/lib/supabase/service";
import { appOrigin, outlookConfig } from "@/server/calendar/config";
import { defaultCalendarId, exchangeOutlookCode, hasCalendarScope, MicrosoftError } from "@/server/calendar/microsoft";
import { takeOutlookPending } from "@/server/calendar/pending";
import { MS_OAUTH_COOKIE, msCookieOptions, openCookie, stateKey } from "@/server/calendar/oauth";
import { readSignedState } from "@/server/calendar/state";
import { saveTokens } from "@/server/calendar/store";

// Microsoft returns the code with response_mode=form_post, because the code is too long for a
// query string: that request dropped the session cookie and the app treated it as a sign-out.
// The verifier was stored on the server when the flow started, so this route does not read the session.

async function workspaceFor(memberId: string): Promise<string | null> {
  const { data } = await createServiceSupabase()
    .from("members")
    .select("workspace_id")
    .eq("id", memberId)
    .maybeSingle<{ workspace_id: string }>();
  return data?.workspace_id ?? null;
}

async function readReturn(request: NextRequest): Promise<{ code: string; state: string; error: string }> {
  if (request.method === "POST") {
    const form = await request.formData();
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === "string" ? value : "";
    };
    return { code: text("code"), state: text("state"), error: text("error") };
  }
  const params = request.nextUrl.searchParams;
  return { code: params.get("code") ?? "", state: params.get("state") ?? "", error: params.get("error") ?? "" };
}

async function finish(request: NextRequest) {
  const cfg = outlookConfig(request.nextUrl.origin);
  if (!cfg) return new NextResponse("Outlook ist auf diesem Server nicht eingerichtet.", { status: 404 });
  const origin = appOrigin(request.nextUrl.origin) ?? "";
  const { code, state, error } = await readReturn(request);
  const payload = readSignedState(state, stateKey(cfg.key));

  const done = (path: string) => {
    const response = NextResponse.redirect(new URL(path, origin), 302);
    response.headers.set("cache-control", "no-store");
    response.cookies.set(MS_OAUTH_COOKIE, "", msCookieOptions(0));
    return response;
  };

  if (!payload) return done("/sign-in");
  const back = `/w/${payload.w}/time`;
  const pending = takeOutlookPending(payload.n);
  const fromCookie = openCookie(request.cookies.get(MS_OAUTH_COOKIE)?.value, cfg.key, payload.m);
  const verifier = pending?.memberId === payload.m ? pending.verifier : fromCookie?.n === payload.n ? fromCookie.v : null;
  const memberId = pending?.memberId ?? payload.m;
  if (!verifier) {
    console.error("outlook callback: pending consent missing");
    return done(`${back}?calendar=ms-failed`);
  }
  const workspaceId = pending?.workspaceId ?? (await workspaceFor(memberId));
  if (!workspaceId) return done(`${back}?calendar=ms-failed`);
  if (error) return done(`${back}?calendar=ms-denied`);
  if (!code) return done(`${back}?calendar=ms-failed`);

  try {
    const tokens = await exchangeOutlookCode(fetch, cfg.oauth, cfg.tenant, code, verifier);
    if (!hasCalendarScope(tokens.scopes)) return done(`${back}?calendar=ms-scope`);
    const calendarId = await defaultCalendarId(fetch, tokens.accessToken);
    if (!calendarId) return done(`${back}?calendar=ms-failed`);
    const saved = await saveTokens(memberId, workspaceId, tokens, tokens.email, cfg.key, "microsoft", [calendarId]);
    return done(`${back}?calendar=${saved ? "ms-connected" : "ms-failed"}`);
  } catch (err) {
    console.error("outlook callback failed", err instanceof MicrosoftError ? err.message : err instanceof Error ? err.name : "error");
    return done(`${back}?calendar=ms-failed`);
  }
}

export function GET(request: NextRequest) {
  return finish(request);
}

export function POST(request: NextRequest) {
  return finish(request);
}
