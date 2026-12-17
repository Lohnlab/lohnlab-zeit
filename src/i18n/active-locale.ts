import { createSourceTranslator, type RichTextParams, type SourceTextFn } from "./source-text";
import { type FlatMessages, SOURCE_LOCALE } from "./types";

let activeLocaleCode = SOURCE_LOCALE;

export type LocaleScope = { code: string; messages: FlatMessages };

let scopeResolver: () => LocaleScope | undefined = () => undefined;

/**
 * Server: a request or job can run in another person's language.
 * The resolver supplies the scope of the current call.
 */
export function registerLocaleScopeResolver(resolver: () => LocaleScope | undefined): void {
  scopeResolver = resolver;
}

/** For formatters outside React. The provider keeps the value current. */
export function setActiveLocaleCode(code: string): void {
  activeLocaleCode = code;
}

export function getActiveLocaleCode(): string {
  return scopeResolver()?.code ?? activeLocaleCode;
}

let activeMessages: FlatMessages = {};

/** For translations outside React components. The provider keeps the value current. */
export function setActiveMessages(messages: FlatMessages): void {
  activeMessages = messages;
}

/** Like `txt` from `useTxt()`, but for helpers without a hook. */
export const txtStatic = ((source: string, params?: RichTextParams) =>
  createSourceTranslator(scopeResolver()?.messages ?? activeMessages)(source, params as RichTextParams)) as SourceTextFn;

/** Translates every string in config objects and lists. Values without a catalog entry stay unchanged. */
export function txtStaticDeep<T>(value: T): T {
  if (typeof value === "string") return txtStatic(value) as T;
  if (Array.isArray(value)) return value.map((entry) => txtStaticDeep(entry)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, txtStaticDeep(entry)]),
    ) as T;
  }
  return value;
}
