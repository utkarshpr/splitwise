-- Undo payments, recently deleted, payment confirmation and default split.
-- Run after v2.sql in Supabase > SQL Editor. Safe to re-run.
begin;

-- ───────── Removed payments show in Activity ─────────
create or replace function splitit_log_settlement_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Skipped when the whole group is being deleted.
  if exists (select 1 from groups where id = old.group_id) then
    insert into activity (group_id, actor, action, summary, meta)
    values (old.group_id, auth.uid(), 'settlement_removed', 'Payment removed',
            jsonb_build_object('amount', old.amount, 'from', old.from_user, 'to', old.to_user));
  end if;
  return old;
end $$;
drop trigger if exists trg_log_settlement_removed on settlements;
create trigger trg_log_settlement_removed after delete on settlements
  for each row execute function splitit_log_settlement_removed();

-- ───────── Default split per group: {user_id: percent} ─────────
alter table groups add column if not exists default_split jsonb;

-- ───────── Payment confirmation ─────────
alter table settlements add column if not exists confirmed boolean not null default true;

-- A payment recorded by someone else waits for the receiver, if the receiver can sign in.
create or replace function splitit_set_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.confirmed := new.to_user = auth.uid()
    or coalesce((select is_ghost from profiles where id = new.to_user), false);
  return new;
end $$;
drop trigger if exists trg_set_confirmed on settlements;
create trigger trg_set_confirmed before insert on settlements
  for each row execute function splitit_set_confirmed();

create or replace function confirm_payment(sid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update settlements set confirmed = true where id = sid and to_user = auth.uid() and is_member(group_id);
  if not found then raise exception 'only the person who was paid can confirm'; end if;
end $$;
grant execute on function confirm_payment(uuid) to authenticated;

-- The receiver can reject a payment as well.
drop policy if exists settlements_reject on settlements;
create policy settlements_reject on settlements for delete using (to_user = auth.uid() and is_member(group_id));

-- ───────── Recently deleted ─────────
create table if not exists deleted_expenses (
  id uuid primary key,
  group_id uuid not null references groups(id) on delete cascade,
  expense jsonb not null,
  splits jsonb not null,
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);
alter table deleted_expenses enable row level security;
drop policy if exists deleted_select on deleted_expenses;
create policy deleted_select on deleted_expenses for select using (is_member(group_id));

-- BEFORE delete, so the splits are still there.
create or replace function splitit_keep_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
declare sp jsonb;
begin
  select jsonb_agg(to_jsonb(s)) into sp from expense_splits s where s.expense_id = old.id;
  -- No splits means a save that failed half way. A missing group means the group is being deleted.
  if sp is not null and exists (select 1 from groups where id = old.group_id) then
    insert into deleted_expenses (id, group_id, expense, splits, deleted_by)
    values (old.id, old.group_id, to_jsonb(old), sp, auth.uid())
    on conflict (id) do update set expense = excluded.expense, splits = excluded.splits,
      deleted_by = excluded.deleted_by, deleted_at = now();
  end if;
  return old;
end $$;
drop trigger if exists trg_keep_deleted on splitit_expenses;
create trigger trg_keep_deleted before delete on splitit_expenses
  for each row execute function splitit_keep_deleted();

create or replace function restore_expense(eid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d deleted_expenses;
begin
  select * into d from deleted_expenses where id = eid;
  if d.id is null or not is_member(d.group_id) then raise exception 'not found'; end if;
  if not (is_admin(d.group_id) or d.deleted_by = auth.uid() or (d.expense->>'created_by')::uuid = auth.uid()) then
    raise exception 'only the creator or an admin can restore this';
  end if;
  insert into splitit_expenses select * from jsonb_populate_record(null::splitit_expenses, d.expense);
  insert into expense_splits select * from jsonb_populate_recordset(null::expense_splits, d.splits);
  delete from deleted_expenses where id = eid;
end $$;
grant execute on function restore_expense(uuid) to authenticated;

commit;
