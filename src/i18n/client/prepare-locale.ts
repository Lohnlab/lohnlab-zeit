import type { FlatMessages, TranslationJobProgress } from "../types";

export async function prepareLocale(code: string): Promise<{
  ready: boolean;
  jobId?: string;
  progressMessages?: FlatMessages;
}> {
  const response = await fetch(`/api/i18n/prepare/${encodeURIComponent(code)}`, { method: "POST" });
  if (!response.ok) {
    throw new Error(`Sprache konnte nicht vorbereitet werden (${response.status})`);
  }
  return (await response.json()) as {
    ready: boolean;
    jobId?: string;
    progressMessages?: FlatMessages;
  };
}

export async function fetchJobProgress(jobId: string): Promise<TranslationJobProgress> {
  const response = await fetch(`/api/i18n/jobs/${encodeURIComponent(jobId)}`);
  if (!response.ok) {
    throw new Error(`Fortschritt nicht verfügbar (${response.status})`);
  }
  return (await response.json()) as TranslationJobProgress;
}
