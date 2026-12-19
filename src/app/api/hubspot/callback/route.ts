import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { atLeast } from "@/server/act";
import { appOrigin } from "@/server/calendar/config";
import { checkCallback } from "@/server/calendar/state";
import { hubspotConfig } from "@/server/hubspot/config";
import { accountInfo, cookieOptions, exchangeCode, introspect, OAUTH_COOKIE, openCookie, stateKey } from "@/server/hubspot/oauth";
import { saveConnection } from "@/server/hubspot/store";
import { syncHubSpot } from "@/server/hubspot/sync";

// GET /api/hubspot/callback?code=...&state=...
// Returns to the connectors page of the workspace named in the signed state.

export async function GET(request: NextRequest) {
  const cfg = hubspotConfig(request.nextUrl.origin);
  if (!cfg) return new NextResponse("HubSpot is not set up on this server.", { status: 404 });
  const origin = appOrigin(request.nextUrl.origin) ?? "";
  const params = request.nextUrl.searchParams;

  const done = (path: string) => {
    const response = NextResponse.redirect(new URL(path, origin), 302);
    response.headers.set("cache-control", "no-store");
    response.cookies.set(OAUTH_COOKIE, "", cookieOptions(0));
    return response;
  };

  const session = await getSession();
  if (!session) return done("/sign-in");

  const check = checkCallback(params.get("state"), stateKey(cfg.key), session.memberships, (memberId) =>
    openCookie(request.cookies.get(OAUTH_COOKIE)?.value, cfg.key, memberId),
  );
  if (!check.ok) return done(check.membership ? `/w/${check.membership.slug}/connectors?hubspot=failed` : "/?hubspot=failed");
  const { membership } = check;
  const back = `/w/${membership.slug}/connectors`;
  if (!atLeast(membership.role, "admin")) return done(`${back}?hubspot=failed`);

  if (params.get("error")) return done(`${back}?hubspot=denied`);
  const code = params.get("code");
  if (!code) return done(`${back}?hubspot=failed`);

  try {
    const tokens = await exchangeCode(cfg.oauth, code);
    const info = await introspect(cfg.oauth, tokens.accessToken, "access_token");
    const account = await accountInfo(tokens.accessToken);
    const portalId = account?.portalId || info?.hubId || tokens.hubId;
    if (!/^[0-9]{1,20}$/.test(portalId)) return done(`${back}?hubspot=failed`);
    const saved = await saveConnection({
      workspaceId: membership.workspaceId,
      memberId: membership.memberId,
      tokens: { ...tokens, scopes: info?.scopes.length ? info.scopes : tokens.scopes },
      portalId,
      portalName: account?.name || info?.hubDomain || "HubSpot",
      uiDomain: account?.uiDomain ?? "app.hubspot.com",
    });
    if (!saved) return done(`${back}?hubspot=failed`);
    await syncHubSpot(membership.workspaceId, "full").catch(() => null);
    return done(`${back}?hubspot=connected`);
  } catch {
    return done(`${back}?hubspot=failed`);
  }
}
