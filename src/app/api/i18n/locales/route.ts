import { NextResponse } from "next/server";
import { SOURCE_LOCALE } from "@/i18n/types";
import { listEnabledLocales } from "@/i18n/server/locales";

export async function GET() {
  try {
    const locales = await listEnabledLocales();
    // Deutsch is always available as source; the picker lists it first via the client.
    const withoutSource = locales.filter((locale) => locale.code !== SOURCE_LOCALE);
    return NextResponse.json(
      { locales: withoutSource },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[i18n] locales:", error);
    return NextResponse.json({ error: "Sprachen nicht verfügbar" }, { status: 500 });
  }
}
