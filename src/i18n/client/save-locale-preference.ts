/** Saves the language on the membership so it follows across devices. Errors do not block the switch. */
export async function saveLocalePreference(code: string, slug?: string): Promise<boolean> {
  try {
    const response = await fetch("/api/i18n/preference", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: code, slug: slug ?? null }),
    });
    if (!response.ok) {
      console.warn("[i18n] Sprache nicht im Profil gespeichert:", response.status);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[i18n] Sprache nicht im Profil gespeichert:", error);
    return false;
  }
}
