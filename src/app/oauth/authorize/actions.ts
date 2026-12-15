"use server";

import { parseAuthorize, redirectAllowed, withParams } from "@/domain/oauth/oauth";
import { getSession } from "@/lib/session";
import { issueCode } from "@/server/oauth/flow";
import { oauthService } from "@/server/oauth/service";
import { scopeAllowed } from "@/server/usage/tokens";
import { accessFor, scopesFor, type AccessId, type Role } from "../../w/[slug]/settings/connect/connect";

type Result = { ok: true; url: string } | { ok: false; error: string };

const AGAIN = "This connection request is no longer valid. Start again from your assistant.";

/**
 * The signed-in person approves an assistant's request: a one-time code is stored for the
 * workspace and access level they chose, and the address to send them back to is returned.
 * Everything in the request is checked again here; nothing the page showed is trusted.
 */
export async function approveConnection(query: string, slug: string, access: string, rates: boolean): Promise<Result> {
  const session = await getSession();
  if (!session || session.demo) return { ok: false, error: "Sign in to connect an assistant." };
  const parsed = parseAuthorize(new URLSearchParams(query));
  if (!parsed.ok) return { ok: false, error: AGAIN };
  const client = await oauthService.client(parsed.value.clientId);
  if (!client || !redirectAllowed(client.redirectUris, parsed.value.redirectUri)) return { ok: false, error: AGAIN };
  const m = session.memberships.find((x) => x.slug === slug);
  if (!m) return { ok: false, error: "Choose a workspace you belong to." };
  const role = m.role as Role;
  const level = accessFor(role).find((a) => a.id === access);
  if (!level) return { ok: false, error: "Your role does not allow that access. Choose another." };
  const scopes = scopesFor(level.id as AccessId, role, rates === true && scopeAllowed(role, "rates:read"));
  const code = await issueCode(
    { client_id: client.clientId, redirect_uri: parsed.value.redirectUri, code_challenge: parsed.value.codeChallenge, workspace_id: m.workspaceId, member_id: m.memberId, scopes },
    oauthService,
  );
  if (!code) return { ok: false, error: "The connection could not be saved. Try again." };
  return { ok: true, url: withParams(parsed.value.redirectUri, { code, state: parsed.value.state }) };
}
