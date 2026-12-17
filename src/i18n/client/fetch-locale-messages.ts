import type { FlatMessages, LocaleInfo } from "../types";

export interface LoadedLocale {
  locale: LocaleInfo;
  messages: FlatMessages;
}

export async function fetchLocaleMessages(code: string): Promise<LoadedLocale> {
  const response = await fetch(`/api/i18n/messages/${encodeURIComponent(code)}`);
  if (!response.ok) {
    throw new Error(`Texte für ${code} konnten nicht geladen werden (${response.status})`);
  }
  return (await response.json()) as LoadedLocale;
}
