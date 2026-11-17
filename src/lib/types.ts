export type Profile = { id: string; name: string }
export type Group = { id: string; name: string; currency: string; created_by: string; invite_code: string }
export type Member = { group_id: string; user_id: string; role: 'admin' | 'member'; profiles: Profile }
export type Split = { expense_id: string; user_id: string; amount: number }
export type Expense = {
  id: string; group_id: string; description: string; amount: number; paid_by: string
  category: string; expense_date: string; notes: string | null; receipt_path: string | null
  recurring: 'weekly' | 'monthly' | null; next_due: string | null; created_by: string
  expense_splits: Split[]
}
export type Settlement = {
  id: string; group_id: string; from_user: string; to_user: string
  amount: number; note: string | null; settled_on: string; created_by: string
}
export const CATEGORIES = ['general', 'food', 'groceries', 'rent', 'travel', 'fuel', 'shopping', 'entertainment', 'bills', 'health']
