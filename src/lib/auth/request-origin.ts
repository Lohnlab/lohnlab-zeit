import { trustedOrigin } from "@/server/email/origin";

/**
 * Public origin for auth redirects (/auth/callback, /auth/sign-out, /auth/reauth).
 * Uses APP_URL / production domain first so reverse proxies (e.g. Render, where request.url
 * resolves to https://localhost:10000) never leak an internal host into Location headers.
 */
export function authOrigin(
  request: { headers: Pick<Headers, "get">; nextUrl: { origin: string } },
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = trustedOrigin(env);
  if (configured) return configured;

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (host) {
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto =
      forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}
