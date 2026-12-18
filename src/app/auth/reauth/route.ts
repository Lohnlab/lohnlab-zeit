import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authOrigin } from "@/lib/auth/request-origin";
import { safeNext } from "@/lib/safe-next";
import { AUTH_COOKIE_ENCODE } from "@/lib/supabase/auth-cookies";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * "Sign in again" before a deletion: ends this session and opens /sign-in with the page to return
 * to. The new sign-in sets a new sign-in time in the access token (the amr claim), which the
 * deletion functions check (migration 0040). POST only, so a link or prefetch cannot sign out.
 */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const next = safeNext(typeof form?.get("next") === "string" ? String(form?.get("next")) : null);
  const url = new URL("/sign-in", authOrigin(request));
  url.searchParams.set("reauth", "1");
  if (next) url.searchParams.set("next", next);
  const response = NextResponse.redirect(url, { status: 303 });

  const supabase = createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      encode: AUTH_COOKIE_ENCODE,
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  await supabase.auth.signOut({ scope: "local" });
  return response;
}
