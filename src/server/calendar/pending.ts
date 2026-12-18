import "server-only";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The Outlook return is a cross-site form post. The PKCE verifier has to be somewhere both the
// start route and the callback can read. A module Map is not enough: Next compiles the two routes
// separately, so each has its own copy. The file is the shared copy. globalThis covers a reload
// of this module inside one process.

type Pending = {
  verifier: string;
  memberId: string;
  workspaceId: string;
  slug: string;
  exp: number;
};

const DIR = join(tmpdir(), "lohnlab-zeit-outlook");
const NONCE = /^[A-Za-z0-9_-]{16,128}$/;

type Store = Map<string, Pending>;
const globalStore = globalThis as typeof globalThis & { __lohnlabOutlookPending?: Store };

function memory(): Store {
  globalStore.__lohnlabOutlookPending ??= new Map();
  return globalStore.__lohnlabOutlookPending;
}

function filePath(nonce: string): string | null {
  if (!NONCE.test(nonce)) return null;
  return join(DIR, `${nonce}.json`);
}

function readFile(nonce: string): Pending | null {
  const path = filePath(nonce);
  if (!path) return null;
  try {
    const row = JSON.parse(readFileSync(path, "utf8")) as Pending;
    return typeof row.verifier === "string" && typeof row.memberId === "string" && typeof row.workspaceId === "string" ? row : null;
  } catch {
    return null;
  }
}

function sweep(now: number) {
  for (const [nonce, row] of memory()) if (row.exp <= now) memory().delete(nonce);
  let names: string[] = [];
  try {
    names = readdirSync(DIR);
  } catch {
    return;
  }
  for (const name of names) {
    const row = readFile(name.replace(/\.json$/, ""));
    if (!row || row.exp <= now) rmSync(join(DIR, name), { force: true });
  }
}

export function saveOutlookPending(nonce: string, value: Omit<Pending, "exp">, ttlSeconds: number): void {
  const path = filePath(nonce);
  if (!path) throw new Error("Outlook-Vorgang hat eine ungültige Kennung.");
  const now = Date.now();
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  sweep(now);
  const row: Pending = { ...value, exp: now + ttlSeconds * 1000 };
  memory().set(nonce, row);
  writeFileSync(path, JSON.stringify(row), { mode: 0o600 });
}

/** Reads and forgets the pending consent, so the state works once. */
export function takeOutlookPending(nonce: string): Omit<Pending, "exp"> | null {
  const now = Date.now();
  sweep(now);
  const row = memory().get(nonce) ?? readFile(nonce);
  memory().delete(nonce);
  const path = filePath(nonce);
  if (path) rmSync(path, { force: true });
  if (!row || row.exp <= now) return null;
  return { verifier: row.verifier, memberId: row.memberId, workspaceId: row.workspaceId, slug: row.slug };
}
