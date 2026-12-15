-- OAuth sign-in for AI assistants that connect to the MCP server (docs/setup/MCP.md).
--
-- An assistant registers itself (oauth_clients), sends the person to /oauth/authorize, and
-- exchanges the code it gets back (oauth_codes) at /api/oauth/token for a workspace API token
-- (public.api_tokens). The token is an ordinary API token of the person who approved: its
-- scopes, the person's role, row-level security and revocation work as for a token made on
-- the API tokens screen. Only server code with the service role reads or writes these tables.

create table public.oauth_clients (
  id uuid primary key default gen_random_uuid(),
  client_id text not null unique check (client_id ~ '^mcp_[A-Za-z0-9_-]{20,60}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 10),
  created_at timestamptz not null default now()
);
alter table public.oauth_clients enable row level security;
revoke all on public.oauth_clients from anon, authenticated;
grant all on public.oauth_clients to service_role;

create table public.oauth_codes (
  -- SHA-256 of the code; the code itself is never stored.
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43,128}$'),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  member_id uuid not null,
  scopes text[] not null check (cardinality(scopes) >= 1),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, member_id) references public.members (workspace_id, id) on delete cascade
);
create index oauth_codes_expires_idx on public.oauth_codes (expires_at);
alter table public.oauth_codes enable row level security;
revoke all on public.oauth_codes from anon, authenticated;
grant all on public.oauth_codes to service_role;

-- Marks a code used and returns it, once: a second call, an expired code or an unknown one
-- returns no row. Codes older than a day are deleted in the same call.
create function public.oauth_redeem_code(p_hash text)
  returns table (client_id text, redirect_uri text, code_challenge text, workspace_id uuid, member_id uuid, scopes text[])
  language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.oauth_codes c where c.expires_at < now() - interval '1 day';
  return query
    update public.oauth_codes c set used_at = now()
     where c.code_hash = p_hash and c.used_at is null and c.expires_at > now()
    returning c.client_id, c.redirect_uri, c.code_challenge, c.workspace_id, c.member_id, c.scopes;
end
$$;
revoke execute on function public.oauth_redeem_code(text) from public, anon, authenticated;
grant execute on function public.oauth_redeem_code(text) to service_role;
