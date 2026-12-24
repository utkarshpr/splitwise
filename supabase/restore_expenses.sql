-- Repair for a project where another app replaced SplitIt's `expenses` table.
-- Paste the whole file into Supabase > SQL Editor > Run. It runs as one transaction and is safe to re-run.
-- It does not touch the `expenses` table. Don't use this for a fresh install (run schema.sql + v2.sql).
begin;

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
alter table splitit_expenses add column if not exists items jsonb;
alter table splitit_expenses add column if not exists original_amount numeric(12,2);
alter table splitit_expenses add column if not exists original_currency text;
alter table splitit_expenses add column if not exists fx_rate numeric(14,6);
alter table splitit_expenses add column if not exists updated_at timestamptz;
alter table splitit_expenses add column if not exists updated_by uuid;
create index if not exists idx_splitit_expenses_group on splitit_expenses(group_id, expense_date desc);

-- NOT VALID: older rows whose expense is gone are kept, new rows are still checked.
alter table expense_splits drop constraint if exists expense_splits_expense_id_fkey;
alter table expense_splits add constraint expense_splits_expense_id_fkey foreign key (expense_id) references splitit_expenses(id) on delete cascade not valid;
alter table comments drop constraint if exists comments_expense_id_fkey;
alter table comments add constraint comments_expense_id_fkey foreign key (expense_id) references splitit_expenses(id) on delete cascade not valid;
alter table reactions drop constraint if exists reactions_expense_id_fkey;
alter table reactions add constraint reactions_expense_id_fkey foreign key (expense_id) references splitit_expenses(id) on delete cascade not valid;

create or replace function expense_group(eid uuid) returns uuid
language sql security definer stable set search_path = public as $$
  select group_id from splitit_expenses where id = eid
$$;

create or replace function can_edit_expense(eid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from splitit_expenses e where e.id = eid
    and (e.created_by = auth.uid() or is_admin(e.group_id)))
$$;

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
    delete from profiles where id = ghost;
  end if;
end $$;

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

grant execute on function run_recurring(uuid) to authenticated;
grant execute on function claim_ghost(uuid, uuid) to authenticated;

alter table splitit_expenses enable row level security;
drop policy if exists expenses_select on splitit_expenses;
create policy expenses_select on splitit_expenses for select using (is_member(group_id));
drop policy if exists expenses_insert on splitit_expenses;
create policy expenses_insert on splitit_expenses for insert with check (is_member(group_id) and created_by = auth.uid());
drop policy if exists expenses_update on splitit_expenses;
create policy expenses_update on splitit_expenses for update using (created_by = auth.uid() or is_admin(group_id));
drop policy if exists expenses_delete on splitit_expenses;
create policy expenses_delete on splitit_expenses for delete using (created_by = auth.uid() or is_admin(group_id));

-- ───────── Restore the six "Her" expenses ─────────
-- Amounts, names and dates come from the Activity log; shares are still in expense_splits.
do $$
declare
  me uuid; rashu uuid; gid uuid; r record;
begin
  select user_id into strict me from expense_splits where expense_id = '2d435ec2-d215-4df7-847d-a8bcfd779305';
  select user_id into strict rashu from expense_splits where expense_id = 'b15f658f-cd8e-46e6-bb5d-b94929d8f93d';
  select g.id into strict gid from groups g where g.name = 'Her'
    and exists (select 1 from group_members m where m.group_id = g.id and m.user_id = me)
    and exists (select 1 from group_members m where m.group_id = g.id and m.user_id = rashu);

  for r in select * from (values
    ('b15f658f-cd8e-46e6-bb5d-b94929d8f93d'::uuid, 'Ticket paid by mr',       6850.00, me,    'travel',   timestamptz '2026-12-05 13:48+05:30'),
    ('8c0111d7-a063-42dd-979b-011264471721'::uuid, 'Train ticket',            2783.00, me,    'travel',   timestamptz '2026-12-05 13:48+05:30'),
    ('2736c81b-6ac4-4b40-a42e-95949ca97489'::uuid, 'Train to mumbai',         3003.00, me,    'travel',   timestamptz '2026-12-09 13:25+05:30'),
    ('61e6622d-42b0-472c-b32a-195fb6500030'::uuid, 'Train to mangalore',      2804.00, me,    'travel',   timestamptz '2026-12-14 21:38+05:30'),
    ('1e681d39-2263-45cc-86de-749b9b555518'::uuid, 'Manav iphone remaining',  3000.00, me,    'shopping', timestamptz '2026-12-15 12:58+05:30'),
    ('2d435ec2-d215-4df7-847d-a8bcfd779305'::uuid, 'Uv jacket',               2000.00, rashu, 'shopping', timestamptz '2026-12-15 13:11+05:30')
  ) as v(id, description, amount, paid_by, category, added) loop
    if (select coalesce(sum(amount), 0) from expense_splits where expense_id = r.id) <> r.amount then
      raise exception 'Saved shares for "%" do not add up to %. Nothing was changed.', r.description, r.amount;
    end if;
    insert into splitit_expenses (id, group_id, description, amount, paid_by, category, expense_date, created_by, created_at)
    values (r.id, gid, r.description, r.amount, r.paid_by, r.category, (r.added at time zone 'Asia/Kolkata')::date, me, r.added)
    on conflict (id) do nothing;
  end loop;
end $$;

-- Triggers come after the restore so it does not add duplicate Activity entries.
drop trigger if exists trg_log_expense on splitit_expenses;
create trigger trg_log_expense after insert or update or delete on splitit_expenses
  for each row execute function splitit_log_expense();

do $$ begin alter publication supabase_realtime add table splitit_expenses; exception when others then null; end $$;

commit;
