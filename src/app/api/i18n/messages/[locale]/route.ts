import { NextResponse } from "next/server";
import { SOURCE_LOCALE } from "@/i18n/types";
import { findEnabledLocale } from "@/i18n/server/locales";
import { loadZeitTranslations } from "@/i18n/server/load-translations";

export async function GET(
  _request: Request,
  context: { params: Promise<{ locale: string }> },
) {
  const { locale: code } = await context.params;
  if (code === SOURCE_LOCALE) {
    return NextResponse.json({
      locale: {
        code: SOURCE_LOCALE,
        nativeName: "Deutsch",
        germanName: "Deutsch",
        flagCountry: "DE",
        rtl: false,
        status: "ready",
      },
      messages: {},
    });
  }

  try {
    const locale = await findEnabledLocale(code);
    if (!locale) return NextResponse.json({ error: "Unbekannte Sprache" }, { status: 404 });
    const messages = await loadZeitTranslations(locale.code, undefined, { fillGaps: true });
    return NextResponse.json(
      { locale, messages },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[i18n] messages:", error);
    return NextResponse.json({ error: "Texte nicht verfügbar" }, { status: 502 });
  }
}
