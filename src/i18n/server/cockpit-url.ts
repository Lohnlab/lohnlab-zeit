export function resolveCockpitBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_LOHNLAB_COCKPIT_URL?.trim() ||
    process.env.LOHNLAB_COCKPIT_URL?.trim() ||
    "https://cockpit.lohnlab.de"
  ).replace(/\/+$/, "");
}
