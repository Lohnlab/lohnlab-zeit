import { NextResponse } from "next/server";
import { fetchTranslationJob } from "@/i18n/server/cockpit-translation-client";
import { setLocaleStatus } from "@/i18n/server/locales";
import { syncLocaleFromCockpit } from "@/i18n/server/load-translations";
import { getSession } from "@/lib/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  try {
    const progress = await fetchTranslationJob(id);
    if (progress.status === "done") {
      // Job payloads do not include the locale; the client will load messages next.
      // Best-effort: when the client asks for messages, fillGaps pulls remaining texts.
    }
    if (progress.status === "failed") {
      // Leave locale status for a later prepare retry.
    }
    return NextResponse.json(progress, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[i18n] Lauf-Fortschritt:", error);
    return NextResponse.json({ error: "Fortschritt nicht verfügbar" }, { status: 502 });
  }
}

/** Marks a locale ready after the Cockpit job finished and syncs texts into Zeit. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  let localeCode: string | null = null;
  try {
    const body = (await request.json()) as { locale?: string };
    localeCode = typeof body.locale === "string" ? body.locale : null;
  } catch {
    localeCode = null;
  }

  try {
    const progress = await fetchTranslationJob(id);
    if (progress.status !== "done" || !localeCode) {
      return NextResponse.json(progress, { headers: { "Cache-Control": "no-store" } });
    }
    await syncLocaleFromCockpit(localeCode);
    await setLocaleStatus(localeCode, "ready");
    return NextResponse.json({ ...progress, synced: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[i18n] Lauf abschließen:", error);
    return NextResponse.json({ error: "Sync nicht verfügbar" }, { status: 502 });
  }
}
