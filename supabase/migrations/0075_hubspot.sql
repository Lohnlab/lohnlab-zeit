-- HubSpot, read only. An owner or admin connects the workspace's HubSpot account with OAuth.
-- The app caches companies, contacts, deals and deal pipelines, and links them to clients and
-- projects so time can be assigned. Nothing is written back to HubSpot.
--
-- Tokens live in hubspot_connections, encrypted by the app (CALENDAR_TOKEN_KEY, workspace id as
-- additional data). The API role cannot read that table. Owners and admins read status through
-- public.hubspot_connection_status. Members read the cache fields needed to find a client or project.

create table public.hubspot_connections (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  portal_id text not null check (portal_id ~ '^[0-9]{1,20}$'),
  portal_name text not null default '' check (length(portal_name) <= 300),
  ui_domain text not null default 'app.hubspot.com' check (ui_domain ~ '^[a-z0-9.-]{1,80}$'),
  refresh_token_ciphertext text not null,
  access_token_ciphertext text,
  access_token_expires_at timestamptz,
  scopes text[] not null default '{}',
  needs_reconnect boolean not null default false,
  connected_by uuid,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_full_sync_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 500),
  foreign key (workspace_id, connected_by) references public.members (workspace_id, id)
);

create trigger block_workspace_move before update of workspace_id on public.hubspot_connections
  for each row execute function app.block_workspace_move();
alter table public.hubspot_connections enable row level security;
revoke all on public.hubspot_connections from anon, authenticated;
grant all on public.hubspot_connections to service_role;

create function public.hubspot_connection_status(p_ws uuid)
  returns table (
    portal_id text,
    portal_name text,
    ui_domain text,
    connected_by_name text,
    connected_at timestamptz,
    last_synced_at timestamptz,
    last_error text,
    needs_reconnect boolean
  )
  language sql stable security definer set search_path = ''
as $$
  select c.portal_id, c.portal_name, c.ui_domain,
         coalesce(nullif(m.name, ''), m.email::text), c.connected_at, c.last_synced_at, c.last_error, c.needs_reconnect
    from public.hubspot_connections c
    left join public.members m on m.workspace_id = c.workspace_id and m.id = c.connected_by
   where c.workspace_id = p_ws and app.role_in(p_ws) in ('owner', 'admin')
$$;
revoke execute on function public.hubspot_connection_status(uuid) from public, anon;
grant execute on function public.hubspot_connection_status(uuid) to authenticated, service_role;

-- Any member may see whether the workspace is connected, without portal internals.
create function public.hubspot_workspace_connected(p_ws uuid)
  returns boolean
  language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.hubspot_connections c
     where c.workspace_id = p_ws and c.needs_reconnect = false
  ) and app.role_in(p_ws) is not null
$$;
revoke execute on function public.hubspot_workspace_connected(uuid) from public, anon;
grant execute on function public.hubspot_workspace_connected(uuid) to authenticated, service_role;

-- Members may open linked HubSpot records. They need the portal id and UI domain, not the token.
create function public.hubspot_portal_for_links(p_ws uuid)
  returns table (portal_id text, ui_domain text)
  language sql stable security definer set search_path = ''
as $$
  select c.portal_id, c.ui_domain
    from public.hubspot_connections c
   where c.workspace_id = p_ws and app.role_in(p_ws) is not null
$$;
revoke execute on function public.hubspot_portal_for_links(uuid) from public, anon;
grant execute on function public.hubspot_portal_for_links(uuid) to authenticated, service_role;

create table public.hubspot_companies (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hubspot_id text not null check (hubspot_id ~ '^[0-9]{1,20}$'),
  name text not null default '' check (length(name) <= 500),
  domain text check (domain is null or length(domain) <= 300),
  website text check (website is null or length(website) <= 500),
  updated_at timestamptz,
  primary key (workspace_id, hubspot_id)
);

create table public.hubspot_contacts (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hubspot_id text not null check (hubspot_id ~ '^[0-9]{1,20}$'),
  first_name text not null default '' check (length(first_name) <= 200),
  last_name text not null default '' check (length(last_name) <= 200),
  email text check (email is null or length(email) <= 320),
  company_id text check (company_id is null or company_id ~ '^[0-9]{1,20}$'),
  updated_at timestamptz,
  primary key (workspace_id, hubspot_id)
);
create index hubspot_contacts_company_idx on public.hubspot_contacts (workspace_id, company_id);

create table public.hubspot_pipelines (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hubspot_id text not null check (length(hubspot_id) between 1 and 80),
  label text not null default '' check (length(label) <= 300),
  stages jsonb not null default '[]' check (jsonb_typeof(stages) = 'array'),
  primary key (workspace_id, hubspot_id)
);

create table public.hubspot_deals (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hubspot_id text not null check (hubspot_id ~ '^[0-9]{1,20}$'),
  name text not null default '' check (length(name) <= 500),
  pipeline_id text check (pipeline_id is null or length(pipeline_id) <= 80),
  stage_id text check (stage_id is null or length(stage_id) <= 80),
  amount text check (amount is null or length(amount) <= 40),
  company_id text check (company_id is null or company_id ~ '^[0-9]{1,20}$'),
  updated_at timestamptz,
  primary key (workspace_id, hubspot_id)
);
create index hubspot_deals_company_idx on public.hubspot_deals (workspace_id, company_id);

create table public.client_hubspot_links (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  client_id uuid not null,
  hubspot_company_id text not null check (hubspot_company_id ~ '^[0-9]{1,20}$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (workspace_id, client_id),
  unique (workspace_id, hubspot_company_id),
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete cascade,
  foreign key (workspace_id, created_by) references public.members (workspace_id, id)
);

create table public.project_hubspot_links (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null,
  hubspot_deal_id text not null check (hubspot_deal_id ~ '^[0-9]{1,20}$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (workspace_id, project_id, hubspot_deal_id),
  unique (workspace_id, hubspot_deal_id),
  foreign key (workspace_id, project_id) references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, created_by) references public.members (workspace_id, id)
);

do $$
declare
  t text;
begin
  foreach t in array array[
    'hubspot_companies', 'hubspot_contacts', 'hubspot_pipelines', 'hubspot_deals',
    'client_hubspot_links', 'project_hubspot_links'
  ]
  loop
    execute format('create trigger block_workspace_move before update of workspace_id on public.%I for each row execute function app.block_workspace_move()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (app.role_in(workspace_id) is not null)',
      t || '_select', t);
  end loop;
end;
$$;

-- Managers and above create clients and projects, so they write the links. Cache rows are written
-- only with the secret key.
grant insert, update, delete on public.client_hubspot_links to authenticated;
grant insert, update, delete on public.project_hubspot_links to authenticated;

create policy client_hubspot_links_write on public.client_hubspot_links
  for all to authenticated
  using (app.role_in(workspace_id) in ('owner', 'admin', 'manager'))
  with check (app.role_in(workspace_id) in ('owner', 'admin', 'manager'));

create policy project_hubspot_links_write on public.project_hubspot_links
  for all to authenticated
  using (app.role_in(workspace_id) in ('owner', 'admin', 'manager'))
  with check (app.role_in(workspace_id) in ('owner', 'admin', 'manager'));

do $$
declare
  t text;
begin
  foreach t in array array[
    'hubspot_connections', 'hubspot_companies', 'hubspot_contacts', 'hubspot_pipelines', 'hubspot_deals',
    'client_hubspot_links', 'project_hubspot_links'
  ]
  loop
    execute format('drop trigger if exists block_pending_deletion on public.%I', t);
    execute format(
      'create trigger block_pending_deletion before insert or update or delete on public.%I
         for each row execute function app.block_pending_deletion()', t);
  end loop;
end;
$$;

do $$
begin
  if to_regprocedure('app.block_demo_spend()') is not null then
    drop trigger if exists block_demo_spend on public.hubspot_connections;
    create trigger block_demo_spend before insert on public.hubspot_connections
      for each row execute function app.block_demo_spend();
  end if;
end;
$$;
