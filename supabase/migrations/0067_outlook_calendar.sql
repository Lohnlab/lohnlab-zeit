-- A member can connect Google and Outlook at the same time. The old primary key was the
-- member alone, so a second calendar account could not be stored.

alter table public.calendar_connections
  add column provider text not null default 'google'
  check (provider in ('google', 'microsoft'));

alter table public.calendar_connections drop constraint calendar_connections_pkey;
alter table public.calendar_connections add primary key (member_id, provider);

grant select (provider) on public.calendar_connections to authenticated;
