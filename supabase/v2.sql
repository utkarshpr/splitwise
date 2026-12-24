-- SplitIt v2 migration. Run AFTER schema.sql, in Supabase > SQL Editor. Safe to re-run.

-- ───────── Profiles: UPI id + "ghost" friends (people without a login) ─────────
alter table profiles add column if not exists upi_id text;
alter table profiles add column if not exists is_ghost boolean not null default false;
alter table profiles drop constraint if exists profiles_id_fkey;   -- ghosts have no auth user

create or replace function delete_profile_on_user_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from profiles where id = old.id; return old; end $$;
drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function delete_profile_on_user_delete();

-- ───────── Groups: budget ─────────
alter table groups add column if not exists budget_monthly numeric(12,2);

-- ───────── Expenses: items, original currency, edit tracking ─────────
alter table splitit_expenses add column if not exists items jsonb;
alter table splitit_expenses add column if not exists original_amount numeric(12,2);
alter table splitit_expenses add column if not exists original_currency text;
alter table splitit_expenses add column if not exists fx_rate numeric(14,6);
alter table splitit_expenses add column if not exists updated_at timestamptz;
alter table splitit_expenses add column if not exists updated_by uuid;

-- Only the creator or an admin may change/remove splits of an expense.
create or replace function can_edit_expense(eid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from splitit_expenses e where e.id = eid
    and (e.created_by = auth.uid() or is_admin(e.group_id)))
$$;
drop policy if exists splits_all on expense_splits;
drop policy if exists splits_select on expense_splits;
create policy splits_select on expense_splits for select using (is_member(expense_group(expense_id)));
drop policy if exists splits_insert on expense_splits;
create policy splits_insert on expense_splits for insert with check (is_member(expense_group(expense_id)));
drop policy if exists splits_update on expense_splits;
create policy splits_update on expense_splits for update using (can_edit_expense(expense_id));
drop policy if exists splits_delete on expense_splits;
create policy splits_delete on expense_splits for delete using (can_edit_expense(expense_id));

-- ───────── Activity feed (written by triggers) ─────────
create table if not exists activity (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  actor uuid,
  action text not null,
  summary text not null,
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_activity_group on activity(group_id, created_at desc);
alter table activity enable row level security;
drop policy if exists activity_select on activity;
create policy activity_select on activity for select using (is_member(group_id));

create or replace function splitit_log_expense() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into activity (group_id, actor, action, summary, meta)
    values (new.group_id, auth.uid(), 'expense_added', new.description, jsonb_build_object('amount', new.amount));
  elsif tg_op = 'UPDATE' then
    if (new.description, new.amount, new.paid_by, new.category, new.expense_date)
       is distinct from (old.description, old.amount, old.paid_by, old.category, old.expense_date) then
      insert into activity (group_id, actor, action, summary, meta)
      values (new.group_id, auth.uid(), 'expense_edited', new.description,
              jsonb_build_object('amount', new.amount, 'old_amount', old.amount, 'old_description', old.description));
    end if;
  elsif tg_op = 'DELETE' then
    if exists (select 1 from groups where id = old.group_id) then
      insert into activity (group_id, actor, action, summary, meta)
      values (old.group_id, auth.uid(), 'expense_deleted', old.description, jsonb_build_object('amount', old.amount));
    end if;
    return old;
  end if;
  return new;
end $$;
drop trigger if exists trg_log_expense on splitit_expenses;
create trigger trg_log_expense after insert or update or delete on splitit_expenses
  for each row execute function splitit_log_expense();

create or replace function log_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into activity (group_id, actor, action, summary, meta)
  values (new.group_id, auth.uid(), 'settled', 'Payment recorded',
          jsonb_build_object('amount', new.amount, 'from', new.from_user, 'to', new.to_user));
  return new;
end $$;
drop trigger if exists trg_log_settlement on settlements;
create trigger trg_log_settlement after insert on settlements
  for each row execute function log_settlement();

create or replace function log_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into activity (group_id, actor, action, summary, meta)
  values (new.group_id, auth.uid(), 'member_joined', 'Joined the group', jsonb_build_object('user', new.user_id));
  return new;
end $$;
drop trigger if exists trg_log_member on group_members;
create trigger trg_log_member after insert on group_members
  for each row execute function log_member();

create or replace function log_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare gid uuid; d text;
begin
  select group_id, description into gid, d from splitit_expenses where id = new.expense_id;
  if gid is not null then
    insert into activity (group_id, actor, action, summary, meta)
    values (gid, auth.uid(), 'commented', d, jsonb_build_object('body', left(new.body, 120)));
  end if;
  return new;
end $$;
drop trigger if exists trg_log_comment on comments;
create trigger trg_log_comment after insert on comments
  for each row execute function log_comment();

-- ───────── Reactions ─────────
create table if not exists reactions (
  expense_id uuid not null references splitit_expenses(id) on delete cascade,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  emoji text not null,
  primary key (expense_id, user_id, emoji)
);
alter table reactions enable row level security;
drop policy if exists reactions_select on reactions;
create policy reactions_select on reactions for select using (is_member(expense_group(expense_id)));
drop policy if exists reactions_insert on reactions;
create policy reactions_insert on reactions for insert with check (is_member(expense_group(expense_id)) and user_id = auth.uid());
drop policy if exists reactions_delete on reactions;
create policy reactions_delete on reactions for delete using (user_id = auth.uid());

-- ───────── Ghost friends + roles ─────────
create or replace function add_ghost_member(gid uuid, nm text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid := gen_random_uuid();
begin
  if not is_member(gid) then raise exception 'not a member'; end if;
  insert into profiles (id, name, is_ghost) values (pid, left(trim(nm), 60), true);
  insert into group_members (group_id, user_id) values (gid, pid);
  return pid;
end $$;
grant execute on function add_ghost_member(uuid, text) to authenticated;

-- A real user takes over a name-only friend's history ("This is me").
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

create or replace function set_member_role(gid uuid, uid uuid, new_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(gid) then raise exception 'admin only'; end if;
  if new_role not in ('admin','member') then raise exception 'bad role'; end if;
  if new_role = 'member' and (select count(*) from group_members where group_id = gid and role = 'admin') <= 1
     and exists (select 1 from group_members where group_id = gid and user_id = uid and role = 'admin') then
    raise exception 'a group needs at least one admin';
  end if;
  update group_members set role = new_role where group_id = gid and user_id = uid;
end $$;
grant execute on function set_member_role(uuid, uuid, text) to authenticated;

-- Admins may remove ghost profiles' rows; ghosts can't leave themselves (handled by admin remove).

-- ───────── Push subscriptions (used by the optional notify edge function) ─────────
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
drop policy if exists push_own on push_subscriptions;
create policy push_own on push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────── Realtime ─────────
do $$ begin alter publication supabase_realtime add table activity; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table reactions; exception when others then null; end $$;
