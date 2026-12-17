import type { TranslationJobProgress, TranslationScopePayload } from "../types";
import { resolveCockpitBaseUrl } from "./cockpit-url";
import { signPayload } from "./hmac";

const TRANSLATION_PATH = "/api/internal/translation";

export class CockpitTranslationError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CockpitTranslationError";
  }
}

/** Domain for LohnLab Zeit UI texts in the Cockpit translation store. */
export const ZEIT_UI_DOMAIN = "zeit_ui" as const;

async function signedRequest<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
  const secret = process.env.LOHNLAB_INTERNAL_NOTIFY_SECRET;
  if (!secret) {
    throw new CockpitTranslationError("LOHNLAB_INTERNAL_NOTIFY_SECRET fehlt", 500);
  }
  const rawBody = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Date.now());

  const response = await fetch(`${resolveCockpitBaseUrl()}${TRANSLATION_PATH}${path}`, {
    method,
    headers: {
      ...(rawBody ? { "Content-Type": "application/json" } : {}),
      "X-LL-Timestamp": timestamp,
      "X-LL-Signature": signPayload(secret, timestamp, rawBody),
    },
    ...(rawBody ? { body: rawBody } : {}),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new CockpitTranslationError(
      `Cockpit-Übersetzung ${path} fehlgeschlagen (${response.status}) ${detail.slice(0, 200)}`,
      response.status,
    );
  }
  return (await response.json()) as T;
}

export async function translateZeitScopesAndWait(locale: string, scopes: TranslationScopePayload[]) {
  return signedRequest<{ translations: Record<string, Record<string, string>> }>(
    "/translate",
    "POST",
    { domain: ZEIT_UI_DOMAIN, locale, wait: true, scopes },
  );
}

export async function startZeitTranslationJob(locale: string, scopes: TranslationScopePayload[]) {
  return signedRequest<{ jobId: string; alreadyRunning: boolean }>("/translate", "POST", {
    domain: ZEIT_UI_DOMAIN,
    locale,
    scopes,
  });
}

export async function fetchTranslationJob(jobId: string): Promise<TranslationJobProgress> {
  return signedRequest<TranslationJobProgress>(`/jobs/${encodeURIComponent(jobId)}`, "GET");
}

export async function sendLocaleRequest(language: string, userId: string | null) {
  return signedRequest<{ ok: true }>("/locales/request", "POST", { language, userId });
}
