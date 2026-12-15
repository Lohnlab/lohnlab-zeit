-- A code belongs to the member who approved it, and the member names the workspace. The
-- workspace_id column of 0064 made oauth_codes a workspace table, which every workspace rule
-- (the read-only trigger of a workspace scheduled for deletion, the deletion itself) would have
-- to cover for a row that lives 5 minutes. Without the column the row goes with its member.

alter table public.oauth_codes drop column workspace_id;
alter table public.oauth_codes
  add constraint oauth_codes_member_fk foreign key (member_id) references public.members (id) on delete cascade;
create index oauth_codes_member_idx on public.oauth_codes (member_id);

create or replace function public.oauth_redeem_code(p_hash text)
  returns table (client_id text, redirect_uri text, code_challenge text, workspace_id uuid, member_id uuid, scopes text[])
  language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.oauth_codes c where c.expires_at < now() - interval '1 day';
  return query
    with spent as (
      update public.oauth_codes c set used_at = now()
       where c.code_hash = p_hash and c.used_at is null and c.expires_at > now()
      returning c.client_id, c.redirect_uri, c.code_challenge, c.member_id, c.scopes
    )
    select s.client_id, s.redirect_uri, s.code_challenge, m.workspace_id, s.member_id, s.scopes
      from spent s join public.members m on m.id = s.member_id;
end
$$;
revoke execute on function public.oauth_redeem_code(text) from public, anon, authenticated;
grant execute on function public.oauth_redeem_code(text) to service_role;
