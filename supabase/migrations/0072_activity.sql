-- Browser activity segments from the Chrome extension: raw focus time per tab, personal rules,
-- and suggested entries (from host rules or an AI batch). Like calendar_*, rows are readable only
-- by the person they belong to (app.is_own_member).

alter type public.entry_source add value if not exists 'activity';

create table public.activity_segments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  member_id uuid not null,
  client_segment_id text not null check (length(client_segment_id) between 8 and 64),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  host text not null check (length(host) between 1 and 253),
  url text check (url is null or length(url) <= 2048),
  title text not null default '' check (length(title) <= 300),
  client text not null default 'chrome-extension' check (length(client) between 1 and 64),
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ended_at > started_at),
  unique (member_id, client_segment_id),
  foreign key (workspace_id, member_id) references public.members (workspace_id, id) on delete cascade
);

create index activity_segments_member_start_idx on public.activity_segments (member_id, started_at);

create trigger block_workspace_move before update of workspace_id on public.activity_segments
  for each row execute function app.block_workspace_move();

alter table public.activity_segments enable row level security;

revoke all on public.activity_segments from anon, authenticated;
grant select, insert, update, delete on public.activity_segments to authenticated;
grant all on public.activity_segments to service_role;

create policy activity_segments_select on public.activity_segments
  for select to authenticated using ((select app.is_own_member(member_id)));
create policy activity_segments_insert on public.activity_segments
  for insert to authenticated with check ((select app.is_own_member(member_id)));
create policy activity_segments_update on public.activity_segments
  for update to authenticated
  using ((select app.is_own_member(member_id)))
  with check ((select app.is_own_member(member_id)));
create policy activity_segments_delete on public.activity_segments
  for delete to authenticated using ((select app.is_own_member(member_id)));

create table public.activity_rules (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  match_kind text not null check (match_kind in ('host')),
  match_value text not null check (length(match_value) between 1 and 253),
  project_id uuid,
  task_id uuid,
  note_template text check (note_template is null or length(note_template) <= 2000),
  hidden boolean not null default false,
  uses int not null default 0 check (uses >= 0),
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (member_id, match_kind, match_value),
  check (hidden or (project_id is not null and task_id is not null)),
  foreign key (workspace_id, member_id) references public.members (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id) references public.projects (workspace_id, id) on delete cascade,
  foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade
);

create trigger block_workspace_move before update of workspace_id on public.activity_rules
  for each row execute function app.block_workspace_move();

alter table public.activity_rules enable row level security;

revoke all on public.activity_rules from anon, authenticated;
grant select, insert, update, delete on public.activity_rules to authenticated;
grant all on public.activity_rules to service_role;

create policy activity_rules_select on public.activity_rules
  for select to authenticated using ((select app.is_own_member(member_id)));
create policy activity_rules_insert on public.activity_rules
  for insert to authenticated with check ((select app.is_own_member(member_id)));
create policy activity_rules_update on public.activity_rules
  for update to authenticated
  using ((select app.is_own_member(member_id)))
  with check ((select app.is_own_member(member_id)));
create policy activity_rules_delete on public.activity_rules
  for delete to authenticated using ((select app.is_own_member(member_id)));

create table public.activity_suggestions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  member_id uuid not null,
  entry_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  minutes int not null check (minutes between 1 and 1440),
  host text not null default '' check (length(host) <= 253),
  title text not null default '' check (length(title) <= 300),
  note text not null default '' check (length(note) <= 2000),
  project_id uuid,
  task_id uuid,
  segment_ids uuid[] not null default '{}',
  confidence text not null default 'medium' check (confidence in ('high', 'medium', 'low')),
  origin text not null default 'rules' check (origin in ('rules', 'ai')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (workspace_id, member_id) references public.members (workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id) references public.projects (workspace_id, id) on delete set null,
  foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete set null
);

create index activity_suggestions_member_day_idx
  on public.activity_suggestions (member_id, entry_date)
  where status = 'pending';

create trigger block_workspace_move before update of workspace_id on public.activity_suggestions
  for each row execute function app.block_workspace_move();

alter table public.activity_suggestions enable row level security;

revoke all on public.activity_suggestions from anon, authenticated;
grant select, insert, update, delete on public.activity_suggestions to authenticated;
grant all on public.activity_suggestions to service_role;

create policy activity_suggestions_select on public.activity_suggestions
  for select to authenticated using ((select app.is_own_member(member_id)));
create policy activity_suggestions_insert on public.activity_suggestions
  for insert to authenticated with check ((select app.is_own_member(member_id)));
create policy activity_suggestions_update on public.activity_suggestions
  for update to authenticated
  using ((select app.is_own_member(member_id)))
  with check ((select app.is_own_member(member_id)));
create policy activity_suggestions_delete on public.activity_suggestions
  for delete to authenticated using ((select app.is_own_member(member_id)));

alter table public.time_entries
  add column activity_suggestion_id uuid references public.activity_suggestions (id) on delete set null;

create unique index time_entries_activity_suggestion_idx
  on public.time_entries (activity_suggestion_id)
  where activity_suggestion_id is not null;
