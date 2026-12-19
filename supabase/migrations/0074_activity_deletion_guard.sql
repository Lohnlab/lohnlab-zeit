-- Activity tables arrived after the deletion guards. Refuse writes while a workspace
-- is scheduled for deletion, same as every other table with workspace_id.

create trigger block_pending_deletion before insert or update or delete on public.activity_segments
  for each row execute function app.block_pending_deletion();
create trigger block_pending_deletion before insert or update or delete on public.activity_rules
  for each row execute function app.block_pending_deletion();
create trigger block_pending_deletion before insert or update or delete on public.activity_suggestions
  for each row execute function app.block_pending_deletion();
