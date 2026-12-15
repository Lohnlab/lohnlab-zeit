import "server-only";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Client, CodeRow, OAuthDeps, Role } from "./flow";

/** The OAuth tables through the service role (migration 0064): no person's session reads them. */
export const oauthService: OAuthDeps = {
  async insertClient(client) {
    const { error } = await createServiceSupabase().from("oauth_clients").insert({ client_id: client.clientId, name: client.name, redirect_uris: client.redirectUris });
    return !error;
  },
  async client(clientId) {
    const { data } = await createServiceSupabase().from("oauth_clients").select("client_id, name, redirect_uris").eq("client_id", clientId).maybeSingle();
    return data ? ({ clientId: data.client_id, name: data.name, redirectUris: data.redirect_uris } as Client) : null;
  },
  async insertCode(row) {
    const { workspace_id: _workspace, ...stored } = row;
    void _workspace;
    const { error } = await createServiceSupabase().from("oauth_codes").insert(stored);
    return !error;
  },
  async redeemCode(hash) {
    const { data, error } = await createServiceSupabase().rpc("oauth_redeem_code", { p_hash: hash });
    if (error) throw new Error("oauth_redeem_code failed");
    return ((Array.isArray(data) ? data[0] : null) as CodeRow | null) ?? null;
  },
  async memberRole(workspaceId, memberId) {
    const { data } = await createServiceSupabase()
      .from("members")
      .select("role, user_id, archived_at, removed_at")
      .eq("workspace_id", workspaceId)
      .eq("id", memberId)
      .maybeSingle();
    if (!data || data.archived_at || data.removed_at || !data.user_id) return null;
    return data.role as Role;
  },
  async insertToken(row) {
    const { error } = await createServiceSupabase().from("api_tokens").insert(row);
    return !error;
  },
};
