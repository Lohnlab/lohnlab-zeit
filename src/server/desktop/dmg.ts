/** Public GitHub asset of the first notarised Mac build. Override with MACOS_DMG_URL. */
export const DEFAULT_MACOS_DMG_URL =
  "https://github.com/Lohnlab/lohnlab-zeit/releases/download/desktop-macos-v0.1.0/LohnLab-Zeit-0.1.0.dmg";

/** Download target for /download/macos. */
export function macosDmgUrl(env: Record<string, string | undefined> = process.env): string {
  const override = env.MACOS_DMG_URL?.trim();
  if (override && /^https:\/\//i.test(override)) return override;
  return DEFAULT_MACOS_DMG_URL;
}
