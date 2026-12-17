import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { afterSignIn } from "@/lib/auth/after-sign-in";
import { authOrigin } from "@/lib/auth/request-origin";
import { DEMO_COOKIE } from "@/lib/demo/token";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

const EMAIL_OTP_TYPES = new Set<EmailOtpType>(["recovery", "signup", "invite", "magiclink", "email", "email_change"]);

/**
 * Auth callback for both Microsoft (Azure) OAuth (?code=...) and email links like password
 * recovery (?token_hash=...&type=recovery or PKCE ?code=...). Exchanges the credential for a
 * session, links memberships, writes session cookies directly onto the redirect response, and
 * sends the user to `next`, /auth/update-password (for recovery), their first workspace, or /start.
 */
export async function GET(request: NextRequest) {
  const origin = authOrigin(request);
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const type = rawType && EMAIL_OTP_TYPES.has(rawType as EmailOtpType) ? (rawType as EmailOtpType) : null;
  const next = searchParams.get("next") ?? (type === "recovery" ? "/auth/update-password" : null);

  const fail = (reason: "callback" | "denied") => {
    const url = new URL("/sign-in", origin);
    url.searchParams.set("error", reason);
    return NextResponse.redirect(url);
  };

  if (searchParams.get("error") === "access_denied") return fail("denied");
  if (!code && !(tokenHash && type)) return fail("callback");

  const pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];
  const supabase = createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const cookie of cookiesToSet) {
          request.cookies.set(cookie.name, cookie.value);
          pendingCookies.push(cookie);
        }
      },
    },
  });

  const authResult = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! });

  if (authResult.error || !authResult.data.user) return fail("callback");

  const destination = await afterSignIn(supabase, authResult.data.user.id, next);
  const response = NextResponse.redirect(new URL(destination, origin));
  for (const { name, value, options } of pendingCookies) {
    response.cookies.set(name, value, options);
  }
  response.cookies.delete(DEMO_COOKIE);
  return response;
}
