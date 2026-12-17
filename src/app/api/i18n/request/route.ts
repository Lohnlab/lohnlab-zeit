import { NextResponse } from "next/server";
import { sendLocaleRequest } from "@/i18n/server/cockpit-translation-client";
import { getSession } from "@/lib/session";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let language = "";
  try {
    const body = (await request.json()) as { language?: string };
    language = typeof body.language === "string" ? body.language.trim() : "";
  } catch {
    language = "";
  }
  if (language.length < 2) {
    return NextResponse.json({ error: "Sprache fehlt" }, { status: 400 });
  }

  try {
    await sendLocaleRequest(language, session.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[i18n] Sprachanfrage:", error);
    return NextResponse.json({ error: "Anfrage nicht gesendet" }, { status: 502 });
  }
}
