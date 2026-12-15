import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { exchange, issueCode, register, type Client, type CodeRow, type OAuthDeps, type Role } from "./flow";

const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

function fakes(role: Role | null = "member") {
  const clients = new Map<string, Client>();
  const codes = new Map<string, CodeRow & { expires_at: string; used: boolean }>();
  const tokens: { workspace_id: string; name: string; token_hash: string; token_hint: string; scopes: string[]; created_by: string }[] = [];
  const deps: OAuthDeps = {
    async insertClient(c) { clients.set(c.clientId, c); return true; },
    async client(id) { return clients.get(id) ?? null; },
    async insertCode(row) { codes.set(row.code_hash, { ...row, used: false }); return true; },
    async redeemCode(hash) {
      const c = codes.get(hash);
      if (!c || c.used || Date.parse(c.expires_at) <= Date.now()) return null;
      c.used = true;
      return c;
    },
    async memberRole() { return role; },
    async insertToken(row) { tokens.push(row); return true; },
  };
  return { deps, clients, codes, tokens };
}

async function approved(f: ReturnType<typeof fakes>, scopes = ["reports:read", "time:write"], now = Date.now()) {
  const reg = await register({ client_name: "Claude", redirect_uris: [REDIRECT] }, f.deps);
  const clientId = reg.body.client_id as string;
  const code = await issueCode({ client_id: clientId, redirect_uri: REDIRECT, code_challenge: CHALLENGE, workspace_id: "w1", member_id: "m1", scopes }, f.deps, now);
  const form = (o: Record<string, string> = {}) => new URLSearchParams({ grant_type: "authorization_code", code: code!, client_id: clientId, redirect_uri: REDIRECT, code_verifier: VERIFIER, ...o });
  return { clientId, code: code!, form };
}

describe("register", () => {
  it("gives a public client id and no secret", async () => {
    const f = fakes();
    const r = await register({ client_name: "Claude", redirect_uris: [REDIRECT] }, f.deps);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" });
    expect(String(r.body.client_id)).toMatch(/^mcp_[A-Za-z0-9_-]{20,60}$/);
    expect(r.body).not.toHaveProperty("client_secret");
  });

  it("refuses a registration without a usable redirect address", async () => {
    expect((await register({ redirect_uris: ["http://example.com/cb"] }, fakes().deps)).status).toBe(400);
  });
});

describe("exchange", () => {
  it("turns an approved code into an API token of the person who approved", async () => {
    const f = fakes();
    const a = await approved(f);
    const r = await exchange(a.form(), f.deps);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ token_type: "Bearer", scope: "reports:read time:write" });
    expect(String(r.body.access_token)).toMatch(/^tt_/);
    expect(f.tokens).toHaveLength(1);
    expect(f.tokens[0]).toMatchObject({ workspace_id: "w1", created_by: "m1", name: "Claude connection", scopes: ["reports:read", "time:write"] });
    expect(f.tokens[0].token_hash).toBe(createHash("sha256").update(String(r.body.access_token)).digest("hex"));
  });

  it("stores the hash of the code, not the code", async () => {
    const f = fakes();
    const a = await approved(f);
    expect([...f.codes.keys()]).toEqual([createHash("sha256").update(a.code).digest("hex")]);
  });

  it("takes a code once", async () => {
    const f = fakes();
    const a = await approved(f);
    expect((await exchange(a.form(), f.deps)).status).toBe(200);
    expect(await exchange(a.form(), f.deps)).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    expect(f.tokens).toHaveLength(1);
  });

  it("refuses the wrong verifier, client or redirect address, and spends the code", async () => {
    const wrongs: Record<string, string>[] = [{ code_verifier: "w".repeat(50) }, { client_id: "mcp_someoneelse0000000000000" }, { redirect_uri: "https://evil.example/cb" }];
    for (const wrong of wrongs) {
      const f = fakes();
      const a = await approved(f);
      expect(await exchange(a.form(wrong), f.deps)).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
      expect(await exchange(a.form(), f.deps)).toMatchObject({ status: 400 });
      expect(f.tokens).toHaveLength(0);
    }
  });

  it("refuses an expired code and an unknown one", async () => {
    const f = fakes();
    const a = await approved(f, ["reports:read"], Date.now() - 301_000);
    expect((await exchange(a.form(), f.deps)).status).toBe(400);
    expect((await exchange(a.form({ code: "x".repeat(43) }), f.deps)).status).toBe(400);
    expect(f.tokens).toHaveLength(0);
  });

  it("refuses when the person left the workspace or their role no longer allows a scope", async () => {
    const gone = fakes(null);
    expect((await exchange((await approved(gone)).form(), gone.deps)).status).toBe(400);
    const member = fakes("member");
    expect((await exchange((await approved(member, ["reports:read", "clients:write"])).form(), member.deps)).status).toBe(400);
    expect(member.tokens).toHaveLength(0);
  });

  it("supports only the authorization code grant", async () => {
    const f = fakes();
    const a = await approved(f);
    expect(await exchange(a.form({ grant_type: "client_credentials" }), f.deps)).toMatchObject({ status: 400, body: { error: "unsupported_grant_type" } });
  });
});
