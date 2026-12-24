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
