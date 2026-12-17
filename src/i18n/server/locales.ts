import "server-only";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { LocaleInfo, LocaleStatus } from "../types";

interface LocaleRecord {
  code: string;
  native_name: string;
  german_name: string;
  flag_country: string;
  rtl: boolean;
  status: LocaleStatus;
}

function toLocaleInfo(record: LocaleRecord): LocaleInfo {
  return {
    code: record.code,
    nativeName: record.native_name,
    germanName: record.german_name,
    flagCountry: record.flag_country,
    rtl: record.rtl,
    status: record.status,
  };
}

export async function listEnabledLocales(): Promise<LocaleInfo[]> {
  const db = createServiceSupabase();
  const { data, error } = await db
    .from("i18n_locales")
    .select("code, native_name, german_name, flag_country, rtl, status")
    .eq("enabled", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Sprachen konnten nicht geladen werden: ${error.message}`);
  return (data as LocaleRecord[]).map(toLocaleInfo);
}

export async function findEnabledLocale(code: string): Promise<LocaleInfo | null> {
  const db = createServiceSupabase();
  const { data, error } = await db
    .from("i18n_locales")
    .select("code, native_name, german_name, flag_country, rtl, status")
    .eq("code", code)
    .eq("enabled", true)
    .maybeSingle();
  if (error) throw new Error(`Sprache konnte nicht geladen werden: ${error.message}`);
  return data ? toLocaleInfo(data as LocaleRecord) : null;
}

export async function setLocaleStatus(code: string, status: LocaleStatus): Promise<void> {
  const db = createServiceSupabase();
  const { error } = await db.from("i18n_locales").update({ status }).eq("code", code);
  if (error) throw new Error(`Sprachstatus konnte nicht gesetzt werden: ${error.message}`);
}
