import { NextResponse } from "next/server";
import { SOURCE_LOCALE } from "@/i18n/types";
import { getSession } from "@/lib/session";
import { createServerSupabase } from "@/lib/supabase/server";

const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let locale = SOURCE_LOCALE;
  let slug: string | null = null;
  try {
    const body = (await request.json()) as { locale?: string; slug?: string | null };
    if (typeof body.locale === "string" && LOCALE_PATTERN.test(body.locale)) locale = body.locale;
    if (typeof body.slug === "string" && body.slug) slug = body.slug;
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }

  const membership =
    (slug ? session.memberships.find((m) => m.slug === slug) : null) ?? session.memberships[0];
  if (!membership) return NextResponse.json({ error: "Kein Workspace" }, { status: 400 });

  const db = await createServerSupabase();
  const { error } = await db.from("member_prefs").upsert({
    member_id: membership.memberId,
    locale,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[i18n] preference:", error);
    return NextResponse.json({ error: "Nicht gespeichert" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, locale });
}
