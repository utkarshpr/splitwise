export type Profile = { id: string; name: string; upi_id?: string | null; is_ghost?: boolean }
export type Group = { id: string; name: string; currency: string; created_by: string; invite_code: string; budget_monthly: number | null; default_split?: Record<string, number> | null }
export type Member = { group_id: string; user_id: string; role: 'admin' | 'member'; archived?: boolean; profiles: Profile }
export type Split = { expense_id: string; user_id: string; amount: number }
export type Item = { name: string; price: number; who: string[] }
export type Expense = {
  id: string; group_id: string; description: string; amount: number; paid_by: string
  category: string; expense_date: string; notes: string | null; receipt_path: string | null
  recurring: 'weekly' | 'monthly' | null; next_due: string | null; created_by: string
  items: Item[] | null; original_amount: number | null; original_currency: string | null; fx_rate: number | null
  updated_at: string | null
  expense_splits: Split[]
}
export type Settlement = {
  id: string; group_id: string; from_user: string; to_user: string
  amount: number; note: string | null; settled_on: string; created_by: string
  confirmed?: boolean // false = waiting for the receiver; absent before features.sql
}
export type Activity = { id: string; group_id: string; actor: string | null; action: string; summary: string; meta: Record<string, unknown> | null; created_at: string }
export type Comment = { id: string; expense_id: string; user_id: string; body: string; created_at: string }
export type Reaction = { expense_id: string; user_id: string; emoji: string }
export const CATEGORIES = ['general', 'food', 'groceries', 'rent', 'travel', 'fuel', 'shopping', 'entertainment', 'bills', 'health']
