import { NextResponse } from "next/server";
import { macosDmgUrl } from "@/server/desktop/dmg";

export const instant = false;

/** One-click download of the current notarised Mac DMG. */
export async function GET(): Promise<NextResponse> {
  return NextResponse.redirect(macosDmgUrl(), 302);
}
