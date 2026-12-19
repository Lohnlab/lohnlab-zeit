import { createHash, timingSafeEqual } from "node:crypto";
import { connectedWorkspaces } from "@/server/hubspot/store";
import { syncHubSpot } from "@/server/hubspot/sync";

// The daily HubSpot read, called with "Authorization: Bearer <CRON_SECRET>", like Asana.
// Each connected workspace is read once. Logs name no workspace or company.

export const maxDuration = 300;

function sameSecret(header: string | null, secret: string): boolean {
  if (!header) return false;
  const a = createHash("sha256").update(header).digest();
  const b = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get("authorization"), secret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  let read = 0;
  let failed = 0;
  for (const ws of await connectedWorkspaces()) {
    const r = await syncHubSpot(ws, "auto").catch(() => ({ ok: false as const, error: "failed" }));
    if (r.ok) read += 1;
    else failed++;
  }
  console.log(`HubSpot job: ${read} workspaces read, ${failed} failed.`);
  return Response.json({ ok: failed === 0, read, failed }, { status: failed ? 500 : 200 });
}
