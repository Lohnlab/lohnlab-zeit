import { NextResponse } from "next/server";
import { GERMAN_CATALOG, PROGRESS_NAMESPACE, germanScopes } from "@/i18n/catalog";
import {
  CockpitTranslationError,
  startZeitTranslationJob,
  translateZeitScopesAndWait,
} from "@/i18n/server/cockpit-translation-client";
import { findEnabledLocale, setLocaleStatus } from "@/i18n/server/locales";
import { scopesMissingFromMessages, upsertTranslationsFromScopes, loadStoredTranslations } from "@/i18n/server/store-translations";
import { getSession } from "@/lib/session";

export const maxDuration = 120;

export async function POST(
  _request: Request,
  context: { params: Promise<{ locale: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { locale: code } = await context.params;
  try {
    const locale = await findEnabledLocale(code);
    if (!locale) return NextResponse.json({ error: "Unbekannte Sprache" }, { status: 404 });

    if (locale.status === "ready") {
      const messages = await loadStoredTranslations(locale.code);
      const gaps = scopesMissingFromMessages(messages);
      if (gaps.length > 0) {
        await startZeitTranslationJob(locale.code, gaps);
      }
      return NextResponse.json({ ready: true });
    }

    await setLocaleStatus(locale.code, "translating");

    const progressScopes = germanScopes([PROGRESS_NAMESPACE]);
    const { translations } = await translateZeitScopesAndWait(locale.code, progressScopes);
    const progressFlat = await upsertTranslationsFromScopes(locale.code, translations);

    const { jobId } = await startZeitTranslationJob(
      locale.code,
      germanScopes(Object.keys(GERMAN_CATALOG) as Array<keyof typeof GERMAN_CATALOG>),
    );

    return NextResponse.json({
      ready: false,
      jobId,
      progressMessages: progressFlat,
    });
  } catch (error) {
    console.error("[i18n] Sprache vorbereiten:", error);
    const status = error instanceof CockpitTranslationError && error.status === 402 ? 503 : 502;
    return NextResponse.json({ error: "Übersetzung nicht verfügbar" }, { status });
  }
}
