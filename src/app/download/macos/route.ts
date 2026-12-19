import { NextResponse } from "next/server";
import { macosDmgUrl } from "@/server/desktop/dmg";

export const instant = false;

/** One-click download of the current notarised Mac DMG. */
export async function GET(): Promise<NextResponse> {
  const response = NextResponse.redirect(macosDmgUrl(), 302);
  response.headers.set("cache-control", "no-store");
  return response;
}
