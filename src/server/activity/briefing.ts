import "server-only";
import { generateObject } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assistantModels } from "@/server/assistant/provider";
import { GATEWAY_OPTIONS } from "@/server/assistant/agents/shared";
import { loadPicker } from "../time-data";

export type BriefingSegment = {
  clientSegmentId: string;
  startedAt: string;
  endedAt: string;
  host: string;
  title: string;
  url: string | null;
  appName?: string | null;
  contextKey?: string | null;
};

export type BriefingTheme = {
  title: string;
  minutes: number;
  apps: string[];
  note?: string;
};

export type BriefingResult = {
  summary: string;
  themes: BriefingTheme[];
  source: "ai" | "heuristic";
};

const STOP = new Set([
  "com",
  "www",
  "app",
  "api",
  "mail",
  "http",
  "https",
  "google",
  "chrome",
  "microsoft",
  "apple",
  "system",
  "posteingang",
  "inbox",
]);

function minutesBetween(start: string, end: string): number {
  const ms = Date.parse(end) - Date.parse(start);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.max(1, Math.round(ms / 60_000));
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function apexHost(host: string): string {
  let h = host.toLowerCase();
  if (h.startsWith("www.")) h = h.slice(4);
  const parts = h.split(".").filter(Boolean);
  if (parts.length <= 2) return h;
  return parts.slice(-2).join(".");
}

function tokensFrom(seg: BriefingSegment): Set<string> {
  const out = new Set<string>();
  const key = seg.contextKey ?? "";
  const parts = key.split(":");
  if (key.startsWith("editor:") && parts.length >= 3) {
    const last = normalizeToken(parts[parts.length - 1]!);
    if (last.length >= 3) out.add(last);
  }
  if (key.startsWith("web:") && parts.length >= 2) {
    const host = parts[parts.length - 1]!;
    const brand = apexHost(host).split(".")[0] ?? host;
    if (brand.length >= 3) out.add(normalizeToken(brand));
  }
  if (seg.url) {
    try {
      const u = new URL(seg.url);
      const brand = apexHost(u.host).split(".")[0] ?? u.host;
      if (brand.length >= 3) out.add(normalizeToken(brand));
      for (const segment of u.pathname.split("/")) {
        const s = normalizeToken(segment);
        if (s.length >= 5 && !STOP.has(s)) out.add(s);
      }
    } catch {
      /* ignore */
    }
  }
  for (const word of seg.title.split(/[^a-zA-Z0-9-]+/)) {
    const s = normalizeToken(word);
    if (s.length >= 5 && !STOP.has(s)) out.add(s);
  }
  return out;
}

function mergeKey(seg: BriefingSegment): string {
  const key = seg.contextKey ?? "";
  if (seg.host === "de.lohnlab.zeit.activity") return "meta:lohnlab-zeit-app";
  if (key.startsWith("web:")) return key;
  if (key.startsWith("editor:")) {
    const parts = key.split(":");
    if (parts.length >= 3) return `theme:project:${parts[parts.length - 1]}`;
  }
  if (key.startsWith("outlook:")) return key;
  const toks = [...tokensFrom(seg)].filter((t) => t.length >= 5);
  if (toks[0]) return `theme:token:${toks.sort((a, b) => b.length - a.length)[0]}`;
  return `app:${seg.host}`;
}

function appLabel(seg: BriefingSegment): string {
  if (seg.appName && seg.appName.trim()) return seg.appName.trim();
  if (seg.host.includes("Chrome")) return "Google Chrome";
  if (seg.host.includes("Outlook")) return "Microsoft Outlook";
  if (seg.host.includes("todesktop") || seg.host.includes("VSCode")) return "Editor";
  return seg.host.split(".").pop() || seg.host;
}

/** Local-style heuristic used when AI is unavailable. */
export function heuristicBriefing(segments: BriefingSegment[]): BriefingResult {
  type Bucket = {
    key: string;
    title: string;
    minutes: number;
    apps: Set<string>;
    tokens: Set<string>;
  };
  const buckets = new Map<string, Bucket>();
  for (const seg of segments) {
    const mins = minutesBetween(seg.startedAt, seg.endedAt);
    if (mins < 1) continue;
    const key = mergeKey(seg);
    const title = (seg.title || appLabel(seg)).slice(0, 72);
    const existing = buckets.get(key);
    const toks = tokensFrom(seg);
    if (existing) {
      existing.minutes += mins;
      existing.apps.add(appLabel(seg));
      for (const t of toks) existing.tokens.add(t);
      if (title.length > existing.title.length) existing.title = title;
    } else {
      buckets.set(key, {
        key,
        title,
        minutes: mins,
        apps: new Set([appLabel(seg)]),
        tokens: toks,
      });
    }
  }

  const list = [...buckets.values()];
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const shared = [...a.tokens].filter((t) => b.tokens.has(t) && t.length >= 5 && !STOP.has(t));
        if (shared.length === 0) continue;
        const cross =
          a.key.startsWith("theme:project:") ||
          b.key.startsWith("theme:project:") ||
          a.key.startsWith("theme:token:") ||
          b.key.startsWith("theme:token:") ||
          (a.key.startsWith("web:") && b.key.startsWith("theme:")) ||
          (b.key.startsWith("web:") && a.key.startsWith("theme:"));
        if (!cross) continue;
        const token = shared.sort((x, y) => y.length - x.length)[0]!;
        a.key = `theme:token:${token}`;
        a.minutes += b.minutes;
        for (const app of b.apps) a.apps.add(app);
        for (const t of b.tokens) a.tokens.add(t);
        if (b.key.startsWith("theme:project:")) a.title = b.title;
        else if (b.title.length > a.title.length) a.title = b.title;
        list.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }

  const themes: BriefingTheme[] = list
    .map((b) => ({
      title: cleanThemeTitle(b.title),
      minutes: b.minutes,
      apps: [...b.apps].sort(),
    }))
    .filter((t) => t.title.length > 0)
    .sort((a, b) => b.minutes - a.minutes);

  const total = themes.reduce((s, t) => s + t.minutes, 0);
  const top = themes.slice(0, 3).map((t) => t.title);
  const summary =
    themes.length === 0
      ? "Heute noch nichts Längeres erfasst."
      : themes.length === 1
        ? `Du hast heute etwa ${total} Minuten an ${top[0]} gearbeitet.`
        : themes.length === 2
          ? `Du hast heute etwa ${total} Minuten erfasst, vor allem an ${top[0]} und ${top[1]}.`
          : `Du hast heute etwa ${total} Minuten erfasst. Am meisten an ${top[0]}, außerdem ${top[1]} und ${top[2]}.`;

  return { summary, themes, source: "heuristic" };
}

function cleanThemeTitle(raw: string): string {
  let t = raw.trim();
  for (const sep of [" — ", " – ", " - "]) {
    if (t.includes(sep)) {
      const [left, right] = t.split(sep).map((s) => s.trim());
      if (left && right && (/\.md|\.plan/i.test(left) || right.length < left.length)) t = right;
    }
  }
  t = t.replace(/_/g, " ").replace(/-/g, " ");
  t = t.replace(/\s+/g, " ").trim();
  if (/wird durchsucht/i.test(t)) return "Outlook-Suche";
  return t.slice(0, 48);
}

function isHumanSummary(text: string): boolean {
  const t = text.trim();
  if (t.length < 12 || t.length > 420) return false;
  const lower = t.toLowerCase();
  if (lower.includes(".md") || lower.includes(".plan")) return false;
  if (lower.includes("contextkey")) return false;
  if (t.includes("—") && t.includes("Min)")) return false;
  return true;
}

const themeSchema = z.object({
  title: z.string().min(1).max(80),
  minutes: z.number().int().min(1).max(24 * 60),
  apps: z.array(z.string()).max(12),
  note: z.string().max(160).optional(),
});

/**
 * Read-only mid-session briefing: themes across apps. Does not write suggestions or entries.
 */
export async function buildActivityBriefing(input: {
  supabase: SupabaseClient;
  workspaceId: string;
  memberId: string;
  segments: BriefingSegment[];
  locale?: string;
}): Promise<BriefingResult> {
  const segments = input.segments.slice(0, 100).filter((s) => s.host && s.startedAt && s.endedAt);
  if (segments.length === 0) {
    return {
      summary: "Heute noch keine auswertbare Aktivität.",
      themes: [],
      source: "heuristic",
    };
  }

  const fallback = heuristicBriefing(segments);

  let catalog: { project: string; client: string | null }[] = [];
  try {
    const picker = await loadPicker(input.supabase, input.workspaceId, input.memberId);
    catalog = picker.projects.slice(0, 60).map((p) => ({
      project: p.name,
      client: p.clientName,
      hubspot: p.hubspotSearch ?? null,
    }));
  } catch {
    catalog = [];
  }

  const compact = segments.map((s) => ({
    host: s.host,
    title: (s.title || "").slice(0, 100),
    url: s.url,
    appName: s.appName ?? null,
    contextKey: s.contextKey ?? null,
    minutes: minutesBetween(s.startedAt, s.endedAt),
  }));

  try {
    const models = assistantModels();
    const result = await generateObject({
      model: models.router,
      ...GATEWAY_OPTIONS,
      temperature: 0,
      schema: z.object({
        summary: z.string().max(500),
        themes: z.array(themeSchema).max(12),
      }),
      prompt: `Du schreibst einen Zwischenstand für LohnLab Zeit (Deutsch, duzen).
Nur der Kurztext zählt für Menschen: 1–2 Sätze, klar, ohne Dateinamen, ohne .md, ohne Bundle-IDs, ohne Minutenlisten in Klammern.
Themen-Titel: kurze Produkt- oder Projektnamen (z. B. „LohnLab Zeit“, „Claude“, „HubSpot“), nie Roh-Fenstertitel.
Gruppiere anwendungsübergreifend. Workspace-Projektnamen nutzen, wenn sie passen.
Keine Kalendertermine, keine To-dos erfinden. Nichts schreiben.

Workspace-Projekte:
${JSON.stringify(catalog)}

Segmente (nur Kontext):
${JSON.stringify(compact)}`,
    });
    const themes = (result.object.themes ?? []).map((t) => ({
      title: cleanThemeTitle(t.title),
      minutes: t.minutes,
      apps: t.apps.slice(0, 8),
      note: t.note?.trim() || undefined,
    }));
    if (themes.length === 0) return fallback;
    const summaryRaw = result.object.summary.trim();
    return {
      summary: isHumanSummary(summaryRaw) ? summaryRaw : fallback.summary,
      themes,
      source: "ai",
    };
  } catch (error) {
    console.error("activity briefing AI failed", error instanceof Error ? error.message : error);
    return fallback;
  }
}
