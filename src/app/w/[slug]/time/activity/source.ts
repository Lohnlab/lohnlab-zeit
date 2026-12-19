/** Label for the activity tile, based on which clients uploaded the day's segments. */
export function activitySourceLabel(clients: string[]): string {
  const desktop = clients.some((c) => c === "desktop-macos" || c === "macos");
  const browser = clients.some((c) => c !== "desktop-macos" && c !== "macos");
  if (desktop && browser) return "Aktivität";
  if (desktop) return "Aus der Mac-App";
  return "Aus dem Browser";
}

export function rawSuggestionMinutes(startsAt: string, endsAt: string): number {
  return Math.max(1, Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000));
}
