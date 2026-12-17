import "server-only";
import { createServiceSupabase } from "@/lib/supabase/service";
import { GERMAN_CATALOG, type Namespace } from "../catalog";
import { flatMessageKey } from "../source-text";
import { sourceHash } from "../source-hash";
import type { FlatMessages, TranslationScopePayload } from "../types";

/** Writes Cockpit translation results into Zeit's own tables. */
export async function upsertTranslationsFromScopes(
  locale: string,
  translations: Record<string, Record<string, string>>,
): Promise<FlatMessages> {
  const db = createServiceSupabase();
  const flat: FlatMessages = {};
  const rows: {
    domain: string;
    scope_id: string;
    key: string;
    locale: string;
    source_hash: string;
    text: string;
  }[] = [];

  for (const [scopeId, byKey] of Object.entries(translations)) {
    const catalog = GERMAN_CATALOG[scopeId as Namespace] as Record<string, string> | undefined;
    for (const [key, text] of Object.entries(byKey)) {
      const source = catalog?.[key];
      if (source === undefined) continue;
      rows.push({
        domain: "zeit_ui",
        scope_id: scopeId,
        key,
        locale,
        source_hash: sourceHash(source),
        text,
      });
      flat[flatMessageKey(scopeId, key)] = text;
    }
  }

  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200);
    const { error } = await db.from("i18n_translations").upsert(batch, {
      onConflict: "domain,scope_id,key,locale",
    });
    if (error) throw new Error(`Übersetzungen speichern: ${error.message}`);
  }

  return flat;
}

export async function loadStoredTranslations(
  locale: string,
  namespaces: Namespace[] = Object.keys(GERMAN_CATALOG) as Namespace[],
): Promise<FlatMessages> {
  const db = createServiceSupabase();
  const messages: FlatMessages = {};
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from("i18n_translations")
      .select("scope_id, key, source_hash, text")
      .eq("domain", "zeit_ui")
      .eq("locale", locale)
      .in("scope_id", namespaces)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Übersetzungen laden: ${error.message}`);
    for (const record of data ?? []) {
      const namespace = record.scope_id as Namespace;
      const source = (GERMAN_CATALOG[namespace] as Record<string, string> | undefined)?.[record.key];
      if (source === undefined || sourceHash(source) !== record.source_hash) continue;
      messages[flatMessageKey(namespace, record.key)] = record.text as string;
    }
    if (!data || data.length < pageSize) break;
  }

  return messages;
}

export function scopesMissingFromMessages(
  messages: FlatMessages,
  namespaces: Namespace[] = Object.keys(GERMAN_CATALOG) as Namespace[],
): TranslationScopePayload[] {
  const incomplete: TranslationScopePayload[] = [];
  for (const namespace of namespaces) {
    const catalog = GERMAN_CATALOG[namespace] as Record<string, string>;
    const missing = Object.entries(catalog)
      .filter(([key]) => messages[flatMessageKey(namespace, key)] === undefined)
      .map(([key, text]) => ({ key, text }));
    if (missing.length > 0) incomplete.push({ scopeId: namespace, entries: missing });
  }
  return incomplete;
}
