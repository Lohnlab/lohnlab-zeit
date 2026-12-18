import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authOrigin } from "@/lib/auth/request-origin";
import { AUTH_COOKIE_ENCODE } from "@/lib/supabase/auth-cookies";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * Signs out and returns to /sign-in. POST only, so a link or prefetch cannot sign a person out.
 * Cookies are written onto the redirect response itself (not via next/headers alone), so the
 * session is actually cleared when the browser follows the 303.
 */
export async function POST(request: NextRequest) {
  const url = new URL("/sign-in", authOrigin(request));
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

  await supabase.auth.signOut({ scope: "global" });
  return response;
}
