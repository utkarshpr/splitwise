-- Lets someone opening an invite link say "I'm <name-only friend>". Run after v2.sql. Safe to re-run.

-- Name-only friends of the group behind an invite code. Real accounts are never listed.
create or replace function group_ghosts(code text)
returns table (id uuid, name text)
language sql security definer stable set search_path = public as $$
  select p.id, p.name from groups g
  join group_members m on m.group_id = g.id
  join profiles p on p.id = m.user_id
  where g.invite_code = code and p.is_ghost
  order by p.name
$$;
grant execute on function group_ghosts(text) to anon, authenticated;

-- Join and take over a name-only friend in one step. Only for people not yet in the group, so an
-- existing member can't merge a friend into themselves by opening the link.
create or replace function join_group_as(code text, ghost uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select g.id into gid from groups g where g.invite_code = code;
  if gid is null then raise exception 'invalid invite link'; end if;
  if exists (select 1 from group_members where group_id = gid and user_id = auth.uid()) then
    raise exception 'you are already in this group';
  end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid());
  perform claim_ghost(gid, ghost);
  return gid;
end $$;
grant execute on function join_group_as(text, uuid) to authenticated;

-- Merge step used above (and by "This is me"). Same as in v2.sql.
create or replace function claim_ghost(gid uuid, ghost uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not is_member(gid) then raise exception 'not a member'; end if;
  if not exists (select 1 from profiles where id = ghost and is_ghost)
     or not exists (select 1 from group_members where group_id = gid and user_id = ghost) then
    raise exception 'not a name-only member of this group';
  end if;
  update expense_splits s set amount = s.amount + g.amount
    from expense_splits g, splitit_expenses e
    where g.user_id = ghost and s.user_id = me and s.expense_id = g.expense_id
      and e.id = g.expense_id and e.group_id = gid;
  delete from expense_splits g using splitit_expenses e
    where g.user_id = ghost and e.id = g.expense_id and e.group_id = gid
      and exists (select 1 from expense_splits s where s.expense_id = g.expense_id and s.user_id = me);
  update expense_splits g set user_id = me from splitit_expenses e
    where g.user_id = ghost and e.id = g.expense_id and e.group_id = gid;
  update splitit_expenses set paid_by = me where group_id = gid and paid_by = ghost;
  update settlements set from_user = me where group_id = gid and from_user = ghost;
  update settlements set to_user = me where group_id = gid and to_user = ghost;
  delete from group_members where group_id = gid and user_id = ghost;
  if not exists (select 1 from group_members where user_id = ghost) and
     not exists (select 1 from expense_splits where user_id = ghost) and
     not exists (select 1 from splitit_expenses where paid_by = ghost or created_by = ghost) and
     not exists (select 1 from settlements where from_user = ghost or to_user = ghost or created_by = ghost) then
    -- A renamed or foreign table may still point at this profile. Keep it then; the merge still stands.
    begin
      delete from profiles where id = ghost;
    exception when foreign_key_violation then null;
    end;
  end if;
end $$;
grant execute on function claim_ghost(uuid, uuid) to authenticated;
