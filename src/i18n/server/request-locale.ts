import type { NextRequest } from "next/server";
import { LOCALE_COOKIE, SOURCE_LOCALE } from "../types";

const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

/** Language of the request (app cookie). Unknown or missing cookie yields German. */
export function readRequestLocale(request: NextRequest): string {
  const value = request.cookies.get(LOCALE_COOKIE)?.value;
  return value && LOCALE_PATTERN.test(value) ? value : SOURCE_LOCALE;
}
