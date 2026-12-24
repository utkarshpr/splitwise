-- SplitIt schema. Paste this whole file into Supabase > SQL Editor > Run.
-- Also enable: Authentication > Providers > "Allow anonymous sign-ins" (for guest join via share link).

create extension if not exists pgcrypto;

-- ───────── Tables ─────────
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Friend',
  created_at timestamptz not null default now()
);

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'INR',
  created_by uuid not null default auth.uid() references profiles(id),
  invite_code text not null unique default encode(gen_random_bytes(8), 'hex'),
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists splitit_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  paid_by uuid not null references profiles(id),
  category text not null default 'general',
  expense_date date not null default current_date,
  notes text,
  receipt_path text,
  recurring text check (recurring in ('weekly','monthly')),
  next_due date,
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists expense_splits (
  expense_id uuid not null references splitit_expenses(id) on delete cascade,
  user_id uuid not null references profiles(id),
  amount numeric(12,2) not null check (amount >= 0),
  primary key (expense_id, user_id)
);

create table if not exists settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  from_user uuid not null references profiles(id),
  to_user uuid not null references profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  settled_on date not null default current_date,
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references splitit_expenses(id) on delete cascade,
  user_id uuid not null default auth.uid() references profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_user on group_members(user_id);
create index if not exists idx_splitit_expenses_group on splitit_expenses(group_id, expense_date desc);
create index if not exists idx_settlements_group on settlements(group_id);

-- ───────── Helper functions (security definer avoids RLS recursion) ─────────
create or replace function is_member(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid())
$$;

create or replace function is_admin(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid() and role = 'admin')
$$;

create or replace function shares_group(uid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from group_members a join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = uid)
$$;

create or replace function expense_group(eid uuid) returns uuid
language sql security definer stable set search_path = public as $$
  select group_id from splitit_expenses where id = eid
$$;

-- ───────── Triggers ─────────
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name',''), split_part(coalesce(new.email,'Friend'), '@', 1)))
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create or replace function add_creator_as_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into group_members (group_id, user_id, role) values (new.id, new.created_by, 'admin');
  return new;
end $$;
drop trigger if exists on_group_created on groups;
create trigger on_group_created after insert on groups
  for each row execute function add_creator_as_admin();

-- ───────── RPCs ─────────
-- Public preview so the share page can show the group name before login.
create or replace function group_preview(code text)
returns table (id uuid, name text, currency text, member_count bigint)
language sql security definer stable set search_path = public as $$
  select g.id, g.name, g.currency, (select count(*) from group_members m where m.group_id = g.id)
  from groups g where g.invite_code = code
$$;
grant execute on function group_preview(text) to anon, authenticated;

create or replace function join_group(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into gid from groups where invite_code = code;
  if gid is null then raise exception 'invalid invite link'; end if;
  insert into group_members (group_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  return gid;
end $$;
grant execute on function join_group(text) to authenticated;

-- Admin can rotate the link (invalidates the old one).
create or replace function regenerate_invite(gid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := encode(gen_random_bytes(8), 'hex');
begin
  if not is_admin(gid) then raise exception 'admin only'; end if;
  update groups set invite_code = c where id = gid;
  return c;
end $$;
grant execute on function regenerate_invite(uuid) to authenticated;

-- Creates due copies of recurring splitit_expenses for a group. Called when a group is opened.
create or replace function run_recurring(gid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r splitit_expenses; nid uuid; n int := 0;
begin
  if not is_member(gid) then raise exception 'not a member'; end if;
  for r in select * from splitit_expenses where group_id = gid and recurring is not null and next_due <= current_date loop
    while r.next_due <= current_date loop
      insert into splitit_expenses (group_id, description, amount, paid_by, category, expense_date, notes, created_by)
      values (r.group_id, r.description, r.amount, r.paid_by, r.category, r.next_due, r.notes, r.created_by)
      returning id into nid;
      insert into expense_splits (expense_id, user_id, amount)
        select nid, user_id, amount from expense_splits where expense_id = r.id;
      r.next_due := case r.recurring when 'weekly' then r.next_due + 7 else (r.next_due + interval '1 month')::date end;
      n := n + 1;
    end loop;
    update splitit_expenses set next_due = r.next_due where id = r.id;
  end loop;
  return n;
end $$;
grant execute on function run_recurring(uuid) to authenticated;

-- ───────── Row Level Security ─────────
alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table splitit_expenses enable row level security;
alter table expense_splits enable row level security;
alter table settlements enable row level security;
alter table comments enable row level security;

drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select using (id = auth.uid() or shares_group(id));
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update using (id = auth.uid());

drop policy if exists groups_select on groups;
create policy groups_select on groups for select using (is_member(id) or created_by = auth.uid());
drop policy if exists groups_insert on groups;
create policy groups_insert on groups for insert with check (created_by = auth.uid());
drop policy if exists groups_update on groups;
create policy groups_update on groups for update using (is_admin(id));
drop policy if exists groups_delete on groups;
create policy groups_delete on groups for delete using (is_admin(id));

drop policy if exists members_select on group_members;
create policy members_select on group_members for select using (is_member(group_id));
drop policy if exists members_update on group_members;
create policy members_update on group_members for update using (is_admin(group_id));
drop policy if exists members_delete on group_members;
create policy members_delete on group_members for delete using (is_admin(group_id) or user_id = auth.uid());

drop policy if exists expenses_select on splitit_expenses;
create policy expenses_select on splitit_expenses for select using (is_member(group_id));
drop policy if exists expenses_insert on splitit_expenses;
create policy expenses_insert on splitit_expenses for insert with check (is_member(group_id) and created_by = auth.uid());
drop policy if exists expenses_update on splitit_expenses;
create policy expenses_update on splitit_expenses for update using (created_by = auth.uid() or is_admin(group_id));
drop policy if exists expenses_delete on splitit_expenses;
create policy expenses_delete on splitit_expenses for delete using (created_by = auth.uid() or is_admin(group_id));

drop policy if exists splits_all on expense_splits;
create policy splits_all on expense_splits for all
  using (is_member(expense_group(expense_id))) with check (is_member(expense_group(expense_id)));

drop policy if exists settlements_select on settlements;
create policy settlements_select on settlements for select using (is_member(group_id));
drop policy if exists settlements_insert on settlements;
create policy settlements_insert on settlements for insert with check (is_member(group_id) and created_by = auth.uid());
drop policy if exists settlements_delete on settlements;
create policy settlements_delete on settlements for delete using (created_by = auth.uid() or is_admin(group_id));

drop policy if exists comments_select on comments;
create policy comments_select on comments for select using (is_member(expense_group(expense_id)));
drop policy if exists comments_insert on comments;
create policy comments_insert on comments for insert with check (is_member(expense_group(expense_id)) and user_id = auth.uid());
drop policy if exists comments_delete on comments;
create policy comments_delete on comments for delete using (user_id = auth.uid());

-- ───────── Receipt storage (path: <group_id>/<file>) ─────────
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict do nothing;

drop policy if exists receipts_read on storage.objects;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and is_member((storage.foldername(name))[1]::uuid));
drop policy if exists receipts_write on storage.objects;
create policy receipts_write on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and is_member((storage.foldername(name))[1]::uuid));

-- ───────── Realtime ─────────
do $$ begin
  alter publication supabase_realtime add table splitit_expenses, expense_splits, settlements, group_members, comments;
exception when others then null; end $$;
