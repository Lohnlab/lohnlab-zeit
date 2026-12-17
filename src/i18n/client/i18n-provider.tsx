"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setActiveLocaleCode, setActiveMessages } from "../active-locale";
import { createIntlFormatters, type IntlFormatters } from "../intl-format";
import { createSourceTranslator, type SourceTextFn } from "../source-text";
import { createTranslator, type TranslateFn } from "../translate-with";
import { SOURCE_LOCALE, type FlatMessages, type LocaleInfo } from "../types";
import { fetchLocaleMessages } from "./fetch-locale-messages";
import {
  readCachedMessages,
  readStoredLocale,
  writeCachedMessages,
  writeLocaleCookie,
  writeStoredLocale,
} from "./locale-storage";

interface ActiveLocale {
  code: string;
  rtl: boolean;
  nativeName: string;
}

const GERMAN_LOCALE: ActiveLocale = { code: SOURCE_LOCALE, rtl: false, nativeName: "Deutsch" };

interface I18nContextValue extends IntlFormatters {
  locale: ActiveLocale;
  isSourceLocale: boolean;
  locales: LocaleInfo[];
  t: TranslateFn;
  txt: SourceTextFn;
  applyLocale: (locale: LocaleInfo, messages: FlatMessages) => void;
  resetToSourceLocale: () => void;
  switchToLocale: (locale: LocaleInfo) => Promise<void>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function applyDocumentAttributes(locale: ActiveLocale): void {
  document.documentElement.lang = locale.code;
  document.documentElement.toggleAttribute("data-rtl-text", locale.rtl);
}

function readInitialState(): { locale: ActiveLocale; messages: FlatMessages } {
  if (typeof window === "undefined") return { locale: GERMAN_LOCALE, messages: {} };
  const stored = readStoredLocale();
  if (!stored || stored.code === SOURCE_LOCALE) return { locale: GERMAN_LOCALE, messages: {} };
  return {
    locale: { code: stored.code, rtl: stored.rtl, nativeName: stored.nativeName },
    messages: readCachedMessages(stored.code) ?? {},
  };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<ActiveLocale>(() => readInitialState().locale);
  const [messages, setMessages] = useState<FlatMessages>(() => readInitialState().messages);
  const [locales, setLocales] = useState<LocaleInfo[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/i18n/locales")
      .then(async (response) => {
        if (!response.ok) throw new Error(`Sprachliste nicht verfügbar (${response.status})`);
        return (await response.json()) as { locales: LocaleInfo[] };
      })
      .then((data) => {
        if (!cancelled) setLocales(data.locales);
      })
      .catch((error) => console.warn("[i18n] Sprachliste:", error));
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = useCallback((next: ActiveLocale, nextMessages: FlatMessages) => {
    setActiveLocaleCode(next.code);
    setActiveMessages(nextMessages);
    writeLocaleCookie(next.code);
    applyDocumentAttributes(next);
    setLocale(next);
    setMessages(nextMessages);
  }, []);

  const applyLocale = useCallback(
    (info: LocaleInfo, nextMessages: FlatMessages) => {
      const next = { code: info.code, rtl: info.rtl, nativeName: info.nativeName };
      writeStoredLocale(next);
      writeCachedMessages(info.code, nextMessages);
      commit(next, nextMessages);
    },
    [commit],
  );

  const resetToSourceLocale = useCallback(() => {
    writeStoredLocale(null);
    commit(GERMAN_LOCALE, {});
  }, [commit]);

  const switchToLocale = useCallback(
    async (info: LocaleInfo) => {
      if (info.code === SOURCE_LOCALE) {
        resetToSourceLocale();
        return;
      }
      const loaded = await fetchLocaleMessages(info.code);
      applyLocale(loaded.locale, loaded.messages);
    },
    [applyLocale, resetToSourceLocale],
  );

  useLayoutEffect(() => {
    writeLocaleCookie(locale.code);
    applyDocumentAttributes(locale);
    setActiveLocaleCode(locale.code);
    setActiveMessages(messages);
  }, [locale, messages]);

  useEffect(() => {
    const stored = readStoredLocale();
    if (!stored || stored.code === SOURCE_LOCALE) return;
    fetchLocaleMessages(stored.code)
      .then((loaded) => applyLocale(loaded.locale, loaded.messages))
      .catch((error) => console.warn("[i18n] Texte nicht aktualisiert:", error));
  }, [applyLocale]);

  const t = useMemo(() => createTranslator(messages), [messages]);
  const txt = useMemo(() => createSourceTranslator(messages), [messages]);
  const formatters = useMemo(() => createIntlFormatters(locale.code), [locale.code]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      isSourceLocale: locale.code === SOURCE_LOCALE,
      locales,
      t,
      txt,
      applyLocale,
      resetToSourceLocale,
      switchToLocale,
      ...formatters,
    }),
    [locale, locales, t, txt, applyLocale, resetToSourceLocale, switchToLocale, formatters],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n braucht den I18nProvider");
  return value;
}

export function useT(): TranslateFn {
  return useI18n().t;
}

/** Translates German source strings by wording: `txt("Speichern")`. */
export function useTxt(): SourceTextFn {
  return useI18n().txt;
}
