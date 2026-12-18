/**
 * The session cookie stores only the access and refresh token.
 * With the Microsoft user and provider tokens in the same cookie it grew past one piece.
 * A reload then kept a torn cookie and the app treated that as a sign-out.
 */
export const AUTH_COOKIE_ENCODE = "tokens-only" as const;

type CookieWrite = { name: string; value: string; options?: { maxAge?: number } };

function clearsLogin(cookie: CookieWrite): boolean {
  return cookie.name.includes("-auth-token") && (cookie.value === "" || cookie.options?.maxAge === 0);
}

/**
 * A failed refresh must not delete the login. A refresh that writes a new session still may
 * drop the old cookie pieces. Sign-out uses its own client and does not call this.
 */
export function keepLogin<T extends CookieWrite>(cookies: T[]): T[] {
  const replacesLogin = cookies.some((cookie) => cookie.name.includes("-auth-token") && cookie.value !== "" && cookie.options?.maxAge !== 0);
  if (replacesLogin) return cookies;
  return cookies.filter((cookie) => !clearsLogin(cookie));
}
