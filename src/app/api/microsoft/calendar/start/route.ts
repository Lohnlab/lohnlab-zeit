import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { createServerSupabase } from "@/lib/supabase/server";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { appOrigin, outlookConfig } from "@/server/calendar/config";
import { outlookAuthUrl } from "@/server/calendar/microsoft";
import { MS_OAUTH_COOKIE, msCookieOptions, sealCookie, stateKey } from "@/server/calendar/oauth";
import { saveOutlookPending } from "@/server/calendar/pending";
import { pkcePair, randomToken, signState, STATE_TTL_SECONDS } from "@/server/calendar/state";

// GET /api/microsoft/calendar/start?w=<slug>
// Sends the signed-in person to Microsoft for read-only access to their Outlook calendar.

const limiter = createRateLimiter(10, 60_000);
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

export async function GET(request: NextRequest) {
  const cfg = outlookConfig(request.nextUrl.origin);
  if (!cfg) return new NextResponse("Outlook ist auf diesem Server nicht eingerichtet.", { status: 404 });

  const slug = request.nextUrl.searchParams.get("w") ?? "";
  const origin = appOrigin(request.nextUrl.origin) ?? "";
  const session = await getSession();
  if (!session) {
    const next = SLUG.test(slug) ? `/w/${slug}/time` : "/";
    return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(next)}`, origin));
  }
  const membership = SLUG.test(slug) ? session.memberships.find((m) => m.slug === slug) : undefined;
  if (!membership) return new NextResponse("Workspace not found.", { status: 404 });
  if (!limiter.take(session.userId)) {
    return new NextResponse("Zu viele Versuche. Warte eine Minute.", { status: 429, headers: { "retry-after": "60" } });
  }

  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("calendar_connections")
    .select("google_email, needs_reconnect")
    .eq("member_id", membership.memberId)
    .eq("provider", "microsoft")
    .maybeSingle<{ google_email: string | null; needs_reconnect: boolean }>();

  const nonce = randomToken(24);
  const { verifier, challenge } = pkcePair();
  const state = signState(
    { m: membership.memberId, w: membership.slug, n: nonce, exp: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS },
    stateKey(cfg.key),
  );
  saveOutlookPending(nonce, { verifier, memberId: membership.memberId, workspaceId: membership.workspaceId, slug: membership.slug }, STATE_TTL_SECONDS);
  const url = outlookAuthUrl(cfg.oauth, cfg.tenant, {
    state,
    challenge,
    consent: !existing || existing.needs_reconnect,
  });

  const response = NextResponse.redirect(url, 302);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(MS_OAUTH_COOKIE, sealCookie({ n: nonce, v: verifier }, cfg.key, membership.memberId), msCookieOptions(STATE_TTL_SECONDS));
  return response;
}
