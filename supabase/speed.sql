-- Faster reads. Run after features.sql in Supabase > SQL Editor. Safe to re-run.
-- Who can see what is unchanged: the read rules now work out "my groups" once per query
-- instead of calling a function for every row.
begin;

create or replace function my_group_ids() returns setof uuid
language sql security definer stable set search_path = public as $$
  select group_id from group_members where user_id = auth.uid()
$$;

create or replace function my_peer_ids() returns setof uuid
language sql security definer stable set search_path = public as $$
  select b.user_id from group_members a join group_members b on b.group_id = a.group_id where a.user_id = auth.uid()
$$;

drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select
  using (id = (select auth.uid()) or id in (select my_peer_ids()));

drop policy if exists groups_select on groups;
create policy groups_select on groups for select
  using (id in (select my_group_ids()) or created_by = (select auth.uid()));

drop policy if exists members_select on group_members;
create policy members_select on group_members for select using (group_id in (select my_group_ids()));

drop policy if exists expenses_select on splitit_expenses;
create policy expenses_select on splitit_expenses for select using (group_id in (select my_group_ids()));

drop policy if exists splits_select on expense_splits;
create policy splits_select on expense_splits for select using (exists (
  select 1 from splitit_expenses e where e.id = expense_id and e.group_id in (select my_group_ids())));

drop policy if exists settlements_select on settlements;
create policy settlements_select on settlements for select using (group_id in (select my_group_ids()));

drop policy if exists activity_select on activity;
create policy activity_select on activity for select using (group_id in (select my_group_ids()));

drop policy if exists deleted_select on deleted_expenses;
create policy deleted_select on deleted_expenses for select using (group_id in (select my_group_ids()));

drop policy if exists comments_select on comments;
create policy comments_select on comments for select using (exists (
  select 1 from splitit_expenses e where e.id = expense_id and e.group_id in (select my_group_ids())));

drop policy if exists reactions_select on reactions;
create policy reactions_select on reactions for select using (exists (
  select 1 from splitit_expenses e where e.id = expense_id and e.group_id in (select my_group_ids())));

-- Indexes matching what the app asks for.
create index if not exists idx_splitit_expenses_group_order on splitit_expenses(group_id, expense_date desc, created_at desc);
drop index if exists idx_splitit_expenses_group;
create index if not exists idx_splitit_expenses_recurring on splitit_expenses(group_id, next_due) where recurring is not null;
create index if not exists idx_settlements_group_order on settlements(group_id, created_at desc);
create index if not exists idx_comments_expense on comments(expense_id, created_at);
create index if not exists idx_deleted_group on deleted_expenses(group_id, deleted_at desc);

commit;

analyze splitit_expenses, expense_splits, group_members, settlements;
