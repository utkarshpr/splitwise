-- Money received (negative expenses) and archiving a group.
-- Run after v2.sql in Supabase > SQL Editor. Safe to re-run.
begin;

-- A refund or returned deposit is stored as a negative expense with negative shares.
alter table splitit_expenses drop constraint if exists splitit_expenses_amount_check;
alter table splitit_expenses add constraint splitit_expenses_amount_check check (amount <> 0);
alter table expense_splits drop constraint if exists expense_splits_amount_check;

-- Archiving hides a group from your own home screen only.
alter table group_members add column if not exists archived boolean not null default false;
create or replace function set_archived(gid uuid, hide boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update group_members set archived = hide where group_id = gid and user_id = auth.uid();
  if not found then raise exception 'not a member'; end if;
end $$;
grant execute on function set_archived(uuid, boolean) to authenticated;

commit;
