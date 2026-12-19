import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compareWorkspaces, placeOf } from "@/domain/workspaces/order";
import { clientFor } from "@/server/harvest-api/session";
import { newApiToken } from "@/server/usage/tokens";

export const DESKTOP_TOKEN_NAME = "LohnLab Zeit macOS";
export const CHROME_TOKEN_NAME = "LohnLab Zeit Chrome";
export const DESKTOP_SCOPES = ["reports:read", "time:write"] as const;

export type DesktopWorkspace = { slug: string; name: string };

export type DesktopConnectResult =
  | { ok: true; token: string; accountId: string; slug: string; appUrl: string }
  | { ok: false; status: number; error: string; message: string; workspaces?: DesktopWorkspace[] };

type MemberRow = {
  id: string;
  role: string;
  prefs: unknown;
  workspace: { id: string; slug: string; name: string; account_id: number | string } | null;
};

function bearerJwt(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/.exec(header);
  const token = match?.[1] ?? null;
  if (!token || token.startsWith("tt_")) return null;
  return token;
}

async function readMemberships(db: SupabaseClient, userId: string): Promise<MemberRow[]> {
  const { data, error } = await db
    .from("members")
    .select("id, role, prefs:member_prefs(workspace_position), workspace:workspaces!inner(id, slug, name, account_id)")
    .eq("user_id", userId)
    .is("archived_at", null)
    .returns<MemberRow[]>();
  if (error) throw new Error(`Could not read memberships: ${error.message}`);
  return (data ?? []).filter((row) => row.workspace !== null);
}

/**
 * Mint a workspace API token for a signed-in person. Used by the Mac app (JWT) and the
 * Chrome extension (cookie session). A previous token with the same name is revoked first.
 */
export async function mintCompanionToken(
  db: SupabaseClient,
  userId: string,
  origin: string,
  tokenName: string,
  workspaceSlug?: string,
): Promise<DesktopConnectResult> {
  const due = await db.rpc("account_deletion_status");
  if (typeof due.data === "string") {
    return {
      ok: false,
      status: 403,
      error: "account_scheduled",
      message: "Das Konto ist zur Löschung vorgemerkt. Bitte zuerst in der Web-App entscheiden.",
    };
  }

  const demoSlug = await db.rpc("public_demo_slug").then((r) => (typeof r.data === "string" ? r.data : null));
  const rows = await readMemberships(db, userId);
  const memberships = rows
    .filter((row) => row.workspace && row.workspace.slug !== demoSlug)
    .map((row) => ({
      memberId: row.id,
      workspaceId: row.workspace!.id,
      slug: row.workspace!.slug,
      name: row.workspace!.name,
      accountId: String(row.workspace!.account_id),
      position: placeOf(row.prefs),
    }))
    .sort(compareWorkspaces);

  if (memberships.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "no_workspace",
      message: "Dieses Konto ist noch in keinem Arbeitsbereich. Bitte eine Einladung abwarten.",
    };
  }

  const wanted = typeof workspaceSlug === "string" ? workspaceSlug.trim() : "";
  const chosen = wanted ? memberships.find((m) => m.slug === wanted) : memberships.length === 1 ? memberships[0] : undefined;

  if (!chosen && memberships.length > 1 && !wanted) {
    return {
      ok: false,
      status: 409,
      error: "choose_workspace",
      message: "Bitte den Arbeitsbereich wählen.",
      workspaces: memberships.map((m) => ({ slug: m.slug, name: m.name })),
    };
  }
  if (!chosen) {
    return { ok: false, status: 404, error: "no_workspace", message: "Dieser Arbeitsbereich ist nicht verfügbar." };
  }

  const { data: existing } = await db
    .from("api_tokens")
    .select("id")
    .eq("workspace_id", chosen.workspaceId)
    .eq("created_by", chosen.memberId)
    .eq("name", tokenName)
    .is("revoked_at", null);
  for (const row of existing ?? []) {
    await db.rpc("revoke_api_token", { p_token: row.id });
  }

  const minted = newApiToken();
  const { error: insertError } = await db.from("api_tokens").insert({
    workspace_id: chosen.workspaceId,
    name: tokenName,
    token_hash: minted.hash,
    token_hint: minted.hint,
    scopes: [...DESKTOP_SCOPES],
    created_by: chosen.memberId,
  });
  if (insertError) {
    return { ok: false, status: 500, error: "server_error", message: "Die Verbindung konnte nicht gespeichert werden. Bitte erneut versuchen." };
  }

  return {
    ok: true,
    token: minted.token,
    accountId: chosen.accountId,
    slug: chosen.slug,
    appUrl: origin.replace(/\/$/, ""),
  };
}

/**
 * After Microsoft or password sign-in, mint a workspace API token for the Mac app.
 * The JWT is a Supabase access token, not a Harvest token.
 */
export async function connectDesktop(request: Request, origin: string): Promise<DesktopConnectResult> {
  const jwt = bearerJwt(request.headers.get("authorization"));
  if (!jwt) {
    return { ok: false, status: 401, error: "unauthorized", message: "Bitte zuerst anmelden." };
  }

  const db = clientFor(jwt);
  const {
    data: { user },
    error: userError,
  } = await db.auth.getUser(jwt);
  if (userError || !user) {
    return { ok: false, status: 401, error: "unauthorized", message: "Die Anmeldung ist ungültig. Bitte erneut anmelden." };
  }

  const body = (await request.json().catch(() => ({}))) as { workspaceSlug?: unknown };
  const wanted = typeof body.workspaceSlug === "string" ? body.workspaceSlug : "";
  return mintCompanionToken(db, user.id, origin, DESKTOP_TOKEN_NAME, wanted);
}
