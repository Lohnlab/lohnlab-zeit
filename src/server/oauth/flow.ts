import { randomBytes } from "node:crypto";
import { CODE_TTL_SECONDS, oauthConnectionName, parseRegistration, pkceMatches, redirectAllowed, sha256Hex } from "@/domain/oauth/oauth";
import { newApiToken, scopeAllowed } from "../usage/tokens";

// The server side of OAuth sign-in for AI assistants (docs/setup/MCP.md):
//
//   1. register: the assistant registers itself and gets a client id. There is no client
//      secret; every client proves itself with PKCE.
//   2. /oauth/authorize (src/app/oauth/authorize): the signed-in person picks a workspace and
//      an access level and approves. issueCode stores the hash of a one-time code for 5 minutes.
//   3. exchange: the assistant sends the code and its PKCE verifier and gets a workspace API
//      token of the person who approved. From there the token works as any other API token:
//      /api/mcp checks it, its scopes and the person's role on every call, and the person or an
//      owner revokes it in Settings.
//
// No I/O but deps, so the tests run it with fakes.

export type Role = "owner" | "admin" | "manager" | "member";
export type Client = { clientId: string; name: string; redirectUris: string[] };
export type CodeRow = { client_id: string; redirect_uri: string; code_challenge: string; workspace_id: string; member_id: string; scopes: string[] };

export type OAuthDeps = {
  insertClient(client: Client): Promise<boolean>;
  client(clientId: string): Promise<Client | null>;
  /** Stores the code's hash. The table holds no workspace: the member names it (migration 0065). */
  insertCode(row: CodeRow & { code_hash: string; expires_at: string }): Promise<boolean>;
  /** Marks the code used and returns it, once. */
  redeemCode(hash: string): Promise<CodeRow | null>;
  /** The member's role when they can still use the workspace, else null. */
  memberRole(workspaceId: string, memberId: string): Promise<Role | null>;
  insertToken(row: { workspace_id: string; name: string; token_hash: string; token_hint: string; scopes: string[]; created_by: string }): Promise<boolean>;
};

export type OAuthReply = { status: number; body: Record<string, unknown> };

const oauthError = (status: number, error: string, description: string): OAuthReply => ({ status, body: { error, error_description: description } });

export async function register(body: unknown, deps: OAuthDeps): Promise<OAuthReply> {
  const parsed = parseRegistration(body);
  if (!parsed.ok) return oauthError(400, parsed.error, parsed.description);
  const client: Client = { clientId: `mcp_${randomBytes(24).toString("base64url")}`, name: parsed.value.name, redirectUris: parsed.value.redirectUris };
  if (!(await deps.insertClient(client))) return oauthError(500, "server_error", "The registration could not be saved. Try again.");
  return {
    status: 201,
    body: {
      client_id: client.clientId,
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
  };
}

/** Stores a one-time code for an approved request and returns the code. */
export async function issueCode(row: CodeRow, deps: OAuthDeps, now = Date.now()): Promise<string | null> {
  const code = randomBytes(32).toString("base64url");
  const saved = await deps.insertCode({ ...row, code_hash: sha256Hex(code), expires_at: new Date(now + CODE_TTL_SECONDS * 1000).toISOString() });
  return saved ? code : null;
}

export async function exchange(form: URLSearchParams, deps: OAuthDeps): Promise<OAuthReply> {
  if (form.get("grant_type") !== "authorization_code") return oauthError(400, "unsupported_grant_type", "grant_type must be authorization_code.");
  const code = form.get("code") ?? "";
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(code)) return oauthError(400, "invalid_grant", "The code is not valid.");
  // The code is spent by this call whatever follows, so a code that leaked cannot be tried twice.
  const row = await deps.redeemCode(sha256Hex(code));
  const invalid = oauthError(400, "invalid_grant", "The code is not valid, has expired or was already used. Connect again from your assistant.");
  if (!row) return invalid;
  if (form.get("client_id") !== row.client_id || form.get("redirect_uri") !== row.redirect_uri) return invalid;
  if (!pkceMatches(form.get("code_verifier"), row.code_challenge)) return invalid;
  const client = await deps.client(row.client_id);
  if (!client || !redirectAllowed(client.redirectUris, row.redirect_uri)) return invalid;
  const role = await deps.memberRole(row.workspace_id, row.member_id);
  if (!role || !row.scopes.every((s) => scopeAllowed(role, s))) return invalid;
  const t = newApiToken();
  const saved = await deps.insertToken({
    workspace_id: row.workspace_id,
    name: oauthConnectionName(client.name),
    token_hash: t.hash,
    token_hint: t.hint,
    scopes: row.scopes,
    created_by: row.member_id,
  });
  if (!saved) return oauthError(500, "server_error", "The connection could not be saved. Try again.");
  return { status: 200, body: { access_token: t.token, token_type: "Bearer", scope: row.scopes.join(" ") } };
}
