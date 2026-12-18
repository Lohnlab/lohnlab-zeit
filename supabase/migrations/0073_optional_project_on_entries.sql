-- Timers and time entries may run without a project (and without a task). Both are null together,
-- or both are set. Entries without a project are not billable. Harvest time endpoints keep only
-- rows that still have a project. RLS allows a person's own null-project timer and entries.

alter table public.timers alter column project_id drop not null;
alter table public.timers alter column task_id drop not null;
alter table public.timers
  add constraint timers_project_task_pair check ((project_id is null) = (task_id is null));

alter table public.time_entries alter column project_id drop not null;
alter table public.time_entries alter column task_id drop not null;
alter table public.time_entries
  add constraint time_entries_project_task_pair check ((project_id is null) = (task_id is null));

-- Billable: no project means not billable. Otherwise the existing task rule (0048).
create or replace function app.default_entry_fields() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_computed boolean;
  v_trusted boolean;
begin
  if not (tg_op = 'UPDATE' and app.task_remap_on()) then
    if new.project_id is null then
      v_computed := false;
      v_trusted := coalesce(auth.uid() is null
        or app.role_in(new.workspace_id) in ('owner', 'admin'), false);
    else
      v_trusted := coalesce(auth.uid() is null
        or app.role_in(new.workspace_id) in ('owner', 'admin')
        or app.manages_project(new.project_id), false);

      select case
        when p.type in ('internal', 'time_off') then false
        else coalesce(pt.billable, t.billable_default, true)
      end
      into v_computed
      from public.projects p
      left join public.project_tasks pt on pt.project_id = p.id and pt.task_id = new.task_id
      left join public.tasks t on t.id = new.task_id
      where p.id = new.project_id;
      v_computed := coalesce(v_computed, true);
    end if;

    if tg_op = 'INSERT' then
      if new.billable is null or not v_trusted then new.billable := v_computed; end if;
    elsif new.project_id is distinct from old.project_id or new.task_id is distinct from old.task_id then
      if not (v_trusted and new.billable is distinct from old.billable) then new.billable := v_computed; end if;
    elsif new.billable is distinct from old.billable and not v_trusted then
      new.billable := old.billable;
    end if;
  end if;

  if tg_op = 'UPDATE' and not app.task_remap_on() then
    new.updated_at := now();
  end if;
  return new;
end
$$;

-- Own rows without a project: the person may insert and update them. With a project, can_log_to
-- still applies.
drop policy if exists time_entries_insert on public.time_entries;
create policy time_entries_insert on public.time_entries for insert to authenticated
  with check (
    app.role_in(workspace_id) in ('owner', 'admin')
    or (member_id = app.member_in(workspace_id) and (project_id is null or app.can_log_to(project_id)))
    or app.manages_project(project_id)
  );

drop policy if exists time_entries_update on public.time_entries;
create policy time_entries_update on public.time_entries for update to authenticated
  using (
    app.role_in(workspace_id) in ('owner', 'admin')
    or member_id = app.member_in(workspace_id)
    or app.manages_project(project_id)
  )
  with check (
    app.role_in(workspace_id) in ('owner', 'admin')
    or (member_id = app.member_in(workspace_id) and (project_id is null or app.can_log_to(project_id)))
    or app.manages_project(project_id)
  );

drop policy if exists timers_insert on public.timers;
create policy timers_insert on public.timers for insert to authenticated
  with check (
    member_id = app.member_in(workspace_id)
    and (project_id is null or app.can_log_to(project_id))
  );

drop policy if exists timers_update on public.timers;
create policy timers_update on public.timers for update to authenticated
  using (member_id = app.member_in(workspace_id))
  with check (
    member_id = app.member_in(workspace_id)
    and (project_id is null or app.can_log_to(project_id))
  );

-- Reports: include entries without a project (left joins; German empty labels).
create or replace function app.report_entries_as(
  p_ws uuid,
  p_role public.member_role,
  p_from date,
  p_to date,
  p_client_ids uuid[] default null,
  p_project_ids uuid[] default null,
  p_task_ids uuid[] default null,
  p_member_ids uuid[] default null,
  p_billable boolean default null,
  p_project_types public.project_type[] default null
) returns table (
  id uuid,
  entry_date date,
  minutes int,
  billable boolean,
  note text,
  created_at timestamptz,
  member_id uuid,
  member_name text,
  client_id uuid,
  client_name text,
  project_id uuid,
  project_name text,
  project_type public.project_type,
  task_id uuid,
  task_name text,
  billable_rate_cents int,
  cost_rate_cents int
)
  language sql stable security invoker set search_path = ''
as $$
  select
    e.id, e.entry_date, e.minutes, e.billable, e.note, e.created_at,
    e.member_id, coalesce(nullif(m.name, ''), m.email::text),
    p.client_id, coalesce(c.name, ''),
    e.project_id, coalesce(p.name, 'Ohne Projekt'), p.type,
    e.task_id, coalesce(t.name, 'Keine Tätigkeit'),
    case
      when p_role in ('owner', 'admin') then coalesce(tm.billable_rate_cents, 0)
      when p_role = 'manager' then coalesce(br.billable_rate_cents, 0)
    end,
    case when p_role = 'owner' then coalesce(tc.cost_rate_cents, 0) end
  from public.time_entries e
  left join public.projects p on p.id = e.project_id
  left join public.clients c on c.id = p.client_id
  left join public.tasks t on t.id = e.task_id
  join public.members m on m.id = e.member_id
  left join public.time_entry_money tm on tm.entry_id = e.id
  left join public.time_entry_costs tc on tc.entry_id = e.id
  left join app.manager_billable_rates(p_ws, p_from, p_to) br on br.entry_id = e.id
  where p_role is not null
    and e.workspace_id = p_ws and e.entry_date between p_from and p_to
    and (p_client_ids is null or p.client_id = any (p_client_ids))
    and (p_project_ids is null or e.project_id = any (p_project_ids))
    and (p_task_ids is null or e.task_id = any (p_task_ids))
    and (p_member_ids is null or e.member_id = any (p_member_ids))
    and (p_billable is null or e.billable = p_billable)
    and (p_project_types is null or p.type = any (p_project_types))
$$;

-- Harvest time entries: only rows with a project (Harvest always has project_id).
create or replace function public.hv_time_entries(
  p_ws uuid,
  p_from date default null,
  p_to date default null,
  p_member uuid default null,
  p_client uuid default null,
  p_project uuid default null,
  p_task uuid default null,
  p_external text default null,
  p_running boolean default null,
  p_billed boolean default null,
  p_approval text default null,
  p_updated_since timestamptz default null,
  p_ref uuid default null,
  p_limit int default 2000,
  p_offset int default 0
) returns table (
  ref uuid, int_id bigint, spent_date date, member_id uuid, user_int bigint, user_name text,
  client_int bigint, client_name text, project_id uuid, project_int bigint, project_name text,
  task_id uuid, task_int bigint, task_name text,
  ua_int bigint, ua_is_manager boolean, ua_active boolean, ua_rate_cents int, ua_created_at timestamptz, ua_updated_at timestamptz,
  ta_int bigint, ta_billable boolean, ta_active boolean, ta_rate_cents int, ta_created_at timestamptz, ta_updated_at timestamptz,
  minutes int, note text, starts_at timestamptz, ends_at timestamptz, billable boolean, is_locked boolean,
  asana_task_gid text, asana_task_name text, is_running boolean, timer_started_at timestamptz,
  budgeted boolean, billable_rate_cents int, created_at timestamptz, updated_at timestamptz, total_count bigint
)
  language sql stable security invoker set search_path = ''
as $$
  with tz as (select w.timezone from public.workspaces w where w.id = p_ws),
  base as (
    select e.id as ref, e.entry_date as spent_date, e.member_id, e.project_id, e.task_id, e.minutes, e.note,
           e.starts_at, e.ends_at, e.billable, e.asana_task_gid, e.asana_task_name, false as is_running,
           null::timestamptz as timer_started_at, e.created_at, e.updated_at
      from public.time_entries e
     where e.workspace_id = p_ws
       and e.project_id is not null
       and e.task_id is not null
       and (p_running is null or p_running = false)
       and (p_ref is null or e.id = p_ref)
       and (p_from is null or e.entry_date >= p_from)
       and (p_to is null or e.entry_date <= p_to)
       and (p_member is null or e.member_id = p_member)
       and (p_project is null or e.project_id = p_project)
       and (p_task is null or e.task_id = p_task)
       and (p_external is null or e.asana_task_gid = p_external)
       and (p_updated_since is null or e.updated_at >= p_updated_since)
       and (p_client is null or exists (select 1 from public.projects px where px.id = e.project_id and px.client_id = p_client))
    union all
    select t.api_ref, (t.started_at at time zone (select timezone from tz))::date, t.member_id, t.project_id, t.task_id,
           null::int, t.note, t.started_at, null, coalesce(pt.billable, tk.billable_default), t.asana_task_gid, t.asana_task_name,
           true, t.started_at, t.created_at, coalesce(app.hv_touched(p_ws, 'time_entry', t.api_ref), t.created_at)
      from public.timers t
      join public.tasks tk on tk.id = t.task_id
      left join public.project_tasks pt on pt.project_id = t.project_id and pt.task_id = t.task_id
     where t.workspace_id = p_ws
       and t.project_id is not null
       and t.task_id is not null
       and (p_running is null or p_running = true)
       and (p_ref is null or t.api_ref = p_ref)
       and (p_member is null or t.member_id = p_member)
       and (p_project is null or t.project_id = p_project)
       and (p_task is null or t.task_id = p_task)
       and (p_external is null or t.asana_task_gid = p_external)
       and (p_updated_since is null or coalesce(app.hv_touched(p_ws, 'time_entry', t.api_ref), t.created_at) >= p_updated_since)
       and (p_client is null or exists (select 1 from public.projects px where px.id = t.project_id and px.client_id = p_client))
  ),
  matching as (
    select b.* from base b
     where (p_billed is null or p_billed = false)
       and (p_approval is null or p_approval = 'unsubmitted')
  ),
  paged as (
    select m.*, count(*) over () as total_count
      from matching m
     order by m.spent_date desc, m.created_at desc, m.ref desc
     limit greatest(least(p_limit, 2000), 0) offset greatest(p_offset, 0)
  )
  select s.ref, app.hv_id(p_ws, 'time_entry', s.ref), s.spent_date, s.member_id,
         app.hv_id(p_ws, 'user', s.member_id), coalesce(nullif(mb.name, ''), 'Person'),
         app.hv_id(p_ws, 'client', p.client_id), c.name, s.project_id, app.hv_id(p_ws, 'project', s.project_id), p.name,
         s.task_id, app.hv_id(p_ws, 'task', s.task_id), tk.name,
         case when pm.project_id is null then null else app.hv_id(p_ws, 'user_assignment', s.project_id, s.member_id) end,
         pm.is_manager, (pm.project_id is not null and mb.archived_at is null),
         case when pm.project_id is null then null else app.hv_assignment_rate(s.project_id, s.member_id) end,
         pm.created_at, case when pm.project_id is null then null else app.hv_touched(p_ws, 'user_assignment', s.project_id, s.member_id) end,
         case when pt.project_id is null then null else app.hv_id(p_ws, 'task_assignment', s.project_id, s.task_id) end,
         coalesce(pt.billable, tk.billable_default), (tk.archived_at is null),
         case when pt.project_id is null then null else (select money.rate_cents from app.hv_project_money(s.project_id) money) end,
         pt.created_at, case when pt.project_id is null then null else app.hv_touched(p_ws, 'task_assignment', s.project_id, s.task_id) end,
         s.minutes, s.note, s.starts_at, s.ends_at, s.billable, app.hv_month_locked(p_ws, s.spent_date),
         s.asana_task_gid, s.asana_task_name, s.is_running, s.timer_started_at,
         coalesce((select b.budget_minutes is not null from app.hv_project_budget(s.project_id) b), false),
         case when s.is_running then null else app.hv_entry_rate(s.ref) end,
         s.created_at, s.updated_at, s.total_count
    from paged s
    join public.members mb on mb.id = s.member_id
    join public.projects p on p.id = s.project_id
    join public.clients c on c.id = p.client_id
    join public.tasks tk on tk.id = s.task_id
    left join public.project_members pm on pm.project_id = s.project_id and pm.member_id = s.member_id
    left join public.project_tasks pt on pt.project_id = s.project_id and pt.task_id = s.task_id
   order by s.spent_date desc, s.created_at desc, s.ref desc
$$;
