import "server-only";
import { GERMAN_CATALOG, type Namespace } from "../catalog";
import { flatMessageKey } from "../source-text";
import type { FlatMessages } from "../types";
import { startZeitTranslationJob, translateZeitScopesAndWait } from "./cockpit-translation-client";
import { loadStoredTranslations, scopesMissingFromMessages, upsertTranslationsFromScopes } from "./store-translations";

const SYNC_FILL_LIMIT = 48;

/**
 * Returns translations that match the current German text (hash).
 * With `fillGaps`, missing or stale keys are pulled from Cockpit and stored locally.
 */
export async function loadZeitTranslations(
  locale: string,
  namespaces: Namespace[] = Object.keys(GERMAN_CATALOG) as Namespace[],
  options: { fillGaps?: boolean } = {},
): Promise<FlatMessages> {
  let messages = await loadStoredTranslations(locale, namespaces);
  if (!options.fillGaps) return messages;

  const incomplete = scopesMissingFromMessages(messages, namespaces);
  if (incomplete.length === 0) return messages;

  try {
    const filled: FlatMessages = {};
    const queued = [];
    let syncBudget = SYNC_FILL_LIMIT;

    for (const scope of incomplete) {
      if (scope.entries.length <= syncBudget) {
        syncBudget -= scope.entries.length;
        const { translations } = await translateZeitScopesAndWait(locale, [scope]);
        Object.assign(filled, await upsertTranslationsFromScopes(locale, translations));
      } else {
        queued.push(scope);
      }
    }

    if (queued.length > 0) {
      await startZeitTranslationJob(locale, queued);
    }

    messages = { ...messages, ...filled };
  } catch (error) {
    console.warn("[i18n] Lücken konnten nicht nachgezogen werden:", error);
  }

  return messages;
}

/** After a Cockpit job finishes, pull all scopes into Zeit's tables. */
export async function syncLocaleFromCockpit(locale: string): Promise<FlatMessages> {
  const scopes = (Object.keys(GERMAN_CATALOG) as Namespace[]).map((namespace) => ({
    scopeId: namespace,
    entries: Object.entries(GERMAN_CATALOG[namespace]).map(([key, text]) => ({
      key,
      text: text as string,
    })),
  }));
  const { translations } = await translateZeitScopesAndWait(locale, scopes);
  return upsertTranslationsFromScopes(locale, translations);
}

export function germanFallbackMessages(): FlatMessages {
  return Object.fromEntries(
    Object.entries(GERMAN_CATALOG).flatMap(([namespace, entries]) =>
      Object.entries(entries).map(([key, text]) => [flatMessageKey(namespace, key), text as string]),
    ),
  );
}
