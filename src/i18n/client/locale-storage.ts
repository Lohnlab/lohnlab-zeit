import { LOCALE_COOKIE, type FlatMessages } from "../types";

const LOCALE_KEY = "lz_locale";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const CATALOG_KEY_PREFIX = "lz_i18n_messages_";

export interface StoredLocale {
  code: string;
  rtl: boolean;
  nativeName: string;
}

/** Must match the pre-paint script (`locale-init-script.ts`). */
export function readStoredLocale(): StoredLocale | null {
  try {
    const raw = localStorage.getItem(LOCALE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLocale>;
    if (typeof parsed.code !== "string") return null;
    return { code: parsed.code, rtl: parsed.rtl === true, nativeName: parsed.nativeName ?? parsed.code };
  } catch (error) {
    console.warn("[i18n] Gespeicherte Sprache nicht lesbar:", error);
    return null;
  }
}

export function writeStoredLocale(locale: StoredLocale | null): void {
  try {
    if (locale) localStorage.setItem(LOCALE_KEY, JSON.stringify(locale));
    else localStorage.removeItem(LOCALE_KEY);
  } catch (error) {
    console.warn("[i18n] Sprache konnte nicht gespeichert werden:", error);
  }
}

export function readCachedMessages(code: string): FlatMessages | null {
  try {
    const raw = localStorage.getItem(`${CATALOG_KEY_PREFIX}${code}`);
    return raw ? (JSON.parse(raw) as FlatMessages) : null;
  } catch (error) {
    console.warn("[i18n] Zwischengespeicherte Texte nicht lesbar:", error);
    return null;
  }
}

export function writeCachedMessages(code: string, messages: FlatMessages): void {
  try {
    localStorage.setItem(`${CATALOG_KEY_PREFIX}${code}`, JSON.stringify(messages));
  } catch (error) {
    console.warn("[i18n] Texte konnten nicht zwischengespeichert werden:", error);
  }
}

/** So the server knows the language on each request. */
export function writeLocaleCookie(code: string): void {
  document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
}
