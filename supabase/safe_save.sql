-- Saves an expense and its split in one step, so a dropped connection cannot leave one without the other.
-- Run after v2.sql in Supabase > SQL Editor. Safe to re-run.
-- "security invoker": the normal row-level security rules still decide who may add or edit.
create or replace function save_expense(eid uuid, e jsonb, splits jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare r splitit_expenses := jsonb_populate_record(null::splitit_expenses, e);
begin
  if coalesce(jsonb_array_length(splits), 0) = 0 then raise exception 'an expense needs at least one share'; end if;

  if exists (select 1 from splitit_expenses where id = eid) then
    update splitit_expenses set
      description = r.description, amount = r.amount, paid_by = r.paid_by, category = r.category,
      expense_date = r.expense_date, notes = r.notes, items = r.items,
      original_amount = coalesce(r.original_amount, original_amount),
      original_currency = coalesce(r.original_currency, original_currency),
      fx_rate = coalesce(r.fx_rate, fx_rate),
      updated_at = now(), updated_by = auth.uid()
    where id = eid;
    if not found then raise exception 'only the creator or an admin can edit this'; end if;
    delete from expense_splits where expense_id = eid;
  else
    insert into splitit_expenses (id, group_id, description, amount, paid_by, category, expense_date, notes,
      receipt_path, recurring, next_due, items, original_amount, original_currency, fx_rate)
    values (eid, r.group_id, r.description, r.amount, r.paid_by, coalesce(r.category, 'general'),
      coalesce(r.expense_date, current_date), r.notes, r.receipt_path, r.recurring, r.next_due, r.items,
      r.original_amount, r.original_currency, r.fx_rate);
  end if;

  insert into expense_splits (expense_id, user_id, amount)
    select eid, s.user_id, s.amount from jsonb_populate_recordset(null::expense_splits, splits) s;
  return eid;
end $$;
grant execute on function save_expense(uuid, jsonb, jsonb) to authenticated;
