import autoShared from "./messages/de/auto-shared.json";
import common from "./messages/de/common.json";
import language from "./messages/de/language.json";
import nav from "./messages/de/nav.json";
import signin from "./messages/de/signin.json";
import translating from "./messages/de/translating.json";
import { flatMessageKey } from "./source-text";
import type { FlatMessages, TranslationScopePayload } from "./types";

/** German source texts per namespace. Each namespace is one translation package. */
export const GERMAN_CATALOG = {
  common,
  nav,
  language,
  translating,
  signin,
  "auto-shared": autoShared,
} as const;

export type Namespace = keyof typeof GERMAN_CATALOG;

/** Namespaces with hand-maintained keys. `auto-*` catalogs come from `txt("...")` in code. */
type KeyedNamespace = Exclude<Namespace, `auto-${string}`>;

export type MessageKey = {
  [N in KeyedNamespace]: `${N}.${Extract<keyof (typeof GERMAN_CATALOG)[N], string>}`;
}[KeyedNamespace];

/** Namespace translated first so the loading screen appears in the target language. */
export const PROGRESS_NAMESPACE: Namespace = "translating";

export const GERMAN_MESSAGES: FlatMessages = Object.fromEntries(
  Object.entries(GERMAN_CATALOG).flatMap(([namespace, entries]) =>
    Object.entries(entries).map(([key, text]) => [flatMessageKey(namespace, key), text as string]),
  ),
);

export function germanScopes(namespaces?: readonly Namespace[]): TranslationScopePayload[] {
  const selected = namespaces ?? (Object.keys(GERMAN_CATALOG) as Namespace[]);
  return selected.map((namespace) => ({
    scopeId: namespace,
    entries: Object.entries(GERMAN_CATALOG[namespace]).map(([key, text]) => ({
      key,
      text: text as string,
    })),
  }));
}

/** Namespaces shown as areas on the loading screen (`translating.area.<namespace>`). */
export function progressAreaNamespaces(): Namespace[] {
  return (Object.keys(GERMAN_CATALOG) as Namespace[]).filter(
    (namespace) => `area.${namespace}` in GERMAN_CATALOG.translating,
  );
}
