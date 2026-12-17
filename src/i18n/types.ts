export type LocaleStatus = "pending" | "translating" | "ready" | "failed";

export interface LocaleInfo {
  code: string;
  nativeName: string;
  germanName: string;
  flagCountry: string;
  rtl: boolean;
  status: LocaleStatus;
}

/** Flat app texts: "namespace.key" to string. */
export type FlatMessages = Record<string, string>;

export interface TranslationEntry {
  key: string;
  text: string;
}

export interface TranslationScopePayload {
  scopeId: string;
  entries: TranslationEntry[];
}

export interface TranslationJobProgress {
  status: "running" | "done" | "failed";
  totalChunks: number;
  doneChunks: number;
  doneScopes: string[];
  failedEntries: number;
}

/** Cookie so the server knows the active language on each request. */
export const LOCALE_COOKIE = "lz_locale";

export const SOURCE_LOCALE = "de";
