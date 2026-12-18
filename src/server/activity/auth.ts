import "server-only";
import { createHash } from "node:crypto";
import { accountMatches, readCredentials } from "@/domain/harvest-api/auth";
import { apiError, UNAUTHORIZED } from "@/domain/harvest-api/errors";
import { runAsApiCaller } from "@/lib/api-caller/store";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Identity } from "@/server/harvest-api/admit";
import { accessTokenFor, clientFor, forgetSession } from "@/server/harvest-api/session";

export type ActivityAuth =
  | { ok: false; status: number; body: unknown }
  | {
      ok: true;
      id: Identity;
      db: ReturnType<typeof clientFor>;
      timezone: string;
      workspaceName: string;
    };

/**
 * Authenticate an /api/activity request with the same Bearer + Harvest-Account-Id as /api/v2.
 * Requires time:write for writes, reports:read for GET.
 */
export async function admitActivity(request: Request, needWrite: boolean): Promise<ActivityAuth> {
  const url = new URL(request.url);
  const creds = readCredentials(request.headers, url.searchParams);
  if (!creds.ok) return { ok: false, status: creds.error.status, body: creds.error.body };
  if (creds.value.fromQuery && needWrite) {
    return {
      ok: false,
      status: 401,
      body: {
        error: "invalid_request",
        error_description: "Send the token in the Authorization header for writes.",
      },
    };
  }
  const hash = createHash("sha256").update(creds.value.token, "utf8").digest("hex");
  const { data, error } = await createServiceSupabase().rpc("api_token_identity", { p_hash: hash });
  if (error) throw new Error("api_token_identity failed");
  const id = ((Array.isArray(data) ? data[0] : null) as Identity | null) ?? null;
  if (!id) return { ok: false, status: 401, body: apiError(401, UNAUTHORIZED).body };
  if (!accountMatches(creds.value.account, { accountId: Number(id.account_id), slug: id.slug })) {
    return { ok: false, status: 404, body: "No such account." };
  }
  const scope = needWrite ? "time:write" : "reports:read";
  if (!id.scopes.includes(scope)) {
    return {
      ok: false,
      status: 403,
      body: {
        status: 403,
        error: "Forbidden",
        message: `This token does not have the ${scope} scope. Create a token with it in Settings, API tokens.`,
      },
    };
  }
  if (needWrite && id.read_only) {
    return {
      ok: false,
      status: 403,
      body: { status: 403, error: "Forbidden", message: "This workspace is scheduled for deletion and is read-only." },
    };
  }

  const access = await accessTokenFor(id.token_id, id.user_id);
  const db = clientFor(access);
  const { data: company, error: companyError } = await db.rpc("hv_company", { p_ws: id.workspace_id });
  const ws = (Array.isArray(company) ? company[0] : null) as { name: string; timezone: string } | null;
  if (companyError || !ws) {
    forgetSession(id.token_id);
    return { ok: false, status: 401, body: apiError(401, UNAUTHORIZED).body };
  }
  return { ok: true, id, db, timezone: ws.timezone, workspaceName: ws.name };
}

export async function withActivityCaller<T>(auth: Extract<ActivityAuth, { ok: true }>, fn: () => Promise<T>): Promise<T> {
  const session = {
    userId: auth.id.user_id,
    email: "",
    accountDeletionDueAt: null,
    memberships: [
      {
        workspaceId: auth.id.workspace_id,
        slug: auth.id.slug,
        name: auth.workspaceName,
        memberId: auth.id.member_id,
        role: auth.id.role,
        logoUrl: null,
        avatarUrl: null,
      },
    ],
  };
  return runAsApiCaller({ session, supabase: auth.db }, fn);
}

export function extensionCors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (!origin || !origin.startsWith("chrome-extension://")) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Harvest-Account-Id, User-Agent, Accept",
    "Access-Control-Max-Age": "86400",
  };
}
