import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTH_COOKIE_ENCODE } from "./auth-cookies";
import { supabasePublishableKey, supabaseUrl } from "./env";

let client: SupabaseClient | undefined;

/**
 * Supabase client for Client Components. One instance per browser tab.
 * The server refreshes the session. This client does not, so a page and the browser
 * cannot rotate the same login at once and throw it away.
 */
export function createBrowserSupabase(): SupabaseClient {
  client ??= createBrowserClient(supabaseUrl(), supabasePublishableKey(), {
    auth: { autoRefreshToken: false },
    cookies: { encode: AUTH_COOKIE_ENCODE },
  });
  return client;
}
