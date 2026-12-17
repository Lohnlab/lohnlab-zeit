import { createHash } from "node:crypto";

/** Must match `lib/translation/source-hash.ts` in the Cockpit. */
export function sourceHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
