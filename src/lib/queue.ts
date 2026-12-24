import { supabase } from './supabase'

export type NewExpense = {
  group_id: string; description: string; amount: number; paid_by: string; category: string
  expense_date: string; notes: string | null; receipt_path?: string | null
  recurring: 'weekly' | 'monthly' | null; next_due: string | null
  items?: unknown; original_amount?: number | null; original_currency?: string | null; fx_rate?: number | null
  splits: { user_id: string; amount: number }[]
}
const KEY = 'splitit-queue'
const read = (): NewExpense[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
export const queuedCount = () => read().length

export async function insertExpense(e: NewExpense) {
  const { splits, ...row } = e
  const { data, error } = await supabase.from('splitit_expenses').insert(row).select('id').single()
  if (error) throw error
  const { error: e2 } = await supabase.from('expense_splits').insert(splits.map((s) => ({ ...s, expense_id: data.id })))
  if (e2) { await supabase.from('splitit_expenses').delete().eq('id', data.id); throw e2 }
}

/** Saves now if online, otherwise queues locally and syncs later. Returns true if queued. */
export async function saveExpense(e: NewExpense): Promise<boolean> {
  if (!navigator.onLine) {
    localStorage.setItem(KEY, JSON.stringify([...read(), e]))
    return true
  }
  await insertExpense(e)
  return false
}

export async function flushQueue() {
  const items = read()
  if (!items.length || !navigator.onLine) return 0
  const left: NewExpense[] = []
  for (const it of items) {
    try { await insertExpense(it) } catch { left.push(it) }
  }
  localStorage.setItem(KEY, JSON.stringify(left))
  return items.length - left.length
}
