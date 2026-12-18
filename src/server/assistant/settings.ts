"use server";

import { context, dbMessage, type Result } from "../act";

/**
 * Sets the workspace's monthly assistant limit, entered in euros. Owner and admin; the write uses
 * the person's own session, so the workspaces_update policy decides.
 */
export async function updateAssistantLimit(slug: string, dollars: string): Promise<Result> {
  const c = await context(slug, "admin");
  if (!c.ok) return c;
  let text = String(dollars ?? "").trim().replace(/^[€$]/, "").replace(/\s*[€$]\s*$/, "").trim();
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".");
  else text = text.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, error: "Gib das Limit in Euro ein, zum Beispiel 50." };
  const cents = Math.round(Number(text) * 100);
  if (cents > 10_000_000) return { ok: false, error: "Gib ein Limit von höchstens 100.000 € ein." };
  const { data, error } = await c.ctx.db
    .from("workspaces")
    .update({ assistant_monthly_limit_cents: cents })
    .eq("id", c.ctx.m.workspaceId)
    .select("id");
  if (error) return { ok: false, error: dbMessage(error) };
  if (!data || data.length === 0) return { ok: false, error: "You do not have permission to change this." };
  return { ok: true };
}
