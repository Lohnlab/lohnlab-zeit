/**
 * Password sign-in (with password reset) is enabled alongside Microsoft sign-in.
 * Set ALLOW_PASSWORD_SIGN_IN=0 to hide and disable it on a deployment.
 */
export function passwordSignInAllowed(env: Record<string, string | undefined> = process.env): boolean {
  return env.ALLOW_PASSWORD_SIGN_IN !== "0";
}
