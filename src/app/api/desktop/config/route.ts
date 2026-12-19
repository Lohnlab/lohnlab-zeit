import { passwordSignInAllowed } from "@/lib/auth/password-sign-in";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { authOrigin } from "@/lib/auth/request-origin";

export const instant = false;

const JSON_TYPE = "application/json; charset=utf-8";

/** Public config for the Mac app: Supabase URL, anon key, password flag. No service role. */
export async function GET(request: Request): Promise<Response> {
  const origin = authOrigin({
    headers: request.headers,
    nextUrl: { origin: new URL(request.url).origin },
  });
  return new Response(
    JSON.stringify({
      appUrl: origin.replace(/\/$/, ""),
      supabaseUrl: supabaseUrl(),
      supabaseAnonKey: supabasePublishableKey(),
      passwordSignIn: passwordSignInAllowed(),
    }),
    { status: 200, headers: { "Content-Type": JSON_TYPE, "Cache-Control": "no-store" } },
  );
}
