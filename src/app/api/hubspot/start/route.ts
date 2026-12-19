import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { atLeast } from "@/server/act";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { appOrigin } from "@/server/calendar/config";
import { randomToken, signState, STATE_TTL_SECONDS } from "@/server/calendar/state";
import { hubspotConfig } from "@/server/hubspot/config";
import { authUrl, cookieOptions, OAUTH_COOKIE, sealCookie, stateKey } from "@/server/hubspot/oauth";

// GET /api/hubspot/start?w=<slug>
// An owner or admin starts the workspace HubSpot connection. State is bound to their membership.

const limiter = createRateLimiter(10, 60_000);
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

export async function GET(request: NextRequest) {
  const cfg = hubspotConfig(request.nextUrl.origin);
  if (!cfg) return new NextResponse("HubSpot is not set up on this server.", { status: 404 });

  const slug = request.nextUrl.searchParams.get("w") ?? "";
  const origin = appOrigin(request.nextUrl.origin) ?? "";
  const session = await getSession();
  if (!session) {
    const next = SLUG.test(slug) ? `/w/${slug}/connectors` : "/";
    return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(next)}`, origin));
  }
  const membership = SLUG.test(slug) ? session.memberships.find((m) => m.slug === slug) : undefined;
  if (!membership) return new NextResponse("Workspace not found.", { status: 404 });
  if (!atLeast(membership.role, "admin")) return new NextResponse("Only an owner or admin can connect HubSpot.", { status: 403 });

  if (!limiter.take(session.userId)) {
    return new NextResponse("Too many attempts. Wait a minute and try again.", { status: 429, headers: { "retry-after": "60" } });
  }

  const nonce = randomToken(24);
  const state = signState(
    { m: membership.memberId, w: membership.slug, n: nonce, exp: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS },
    stateKey(cfg.key),
  );
  const response = NextResponse.redirect(authUrl(cfg.oauth, state), 302);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(OAUTH_COOKIE, sealCookie({ n: nonce, v: nonce }, cfg.key, membership.memberId), cookieOptions(STATE_TTL_SECONDS));
  return response;
}
