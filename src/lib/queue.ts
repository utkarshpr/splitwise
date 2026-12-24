import { supabase } from './supabase'

export type NewExpense = {
  id?: string // set when queued, so a retry cannot add it twice
  group_id: string; description: string; amount: number; paid_by: string; category: string
  expense_date: string; notes: string | null; receipt_path?: string | null
  recurring: 'weekly' | 'monthly' | null; next_due: string | null
  items?: unknown; original_amount?: number | null; original_currency?: string | null; fx_rate?: number | null
  splits: { user_id: string; amount: number }[]
}
const KEY = 'splitit-queue'
const read = (): NewExpense[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
export const queuedCount = () => read().length

type Saved = Omit<NewExpense, 'splits'> | Record<string, unknown>

/** Writes the expense and its split together (safe_save.sql). Pass the same id again to edit or retry. */
export async function writeExpense(id: string, row: Saved, splits: NewExpense['splits']) {
  const { error } = await supabase.rpc('save_expense', { eid: id, e: row, splits })
  if (!error) return
  if (error.code !== 'PGRST202') throw error
  // safe_save.sql has not been run yet: save in two steps, as before.
  const found = await supabase.from('splitit_expenses').select('id').eq('id', id)
  if (found.error) throw found.error
  const editing = Boolean(found.data?.length)
  const main = editing
    ? await supabase.from('splitit_expenses').update(row).eq('id', id)
    : await supabase.from('splitit_expenses').insert({ ...row, id })
  if (main.error) throw main.error
  const old = editing ? await supabase.from('expense_splits').select('*').eq('expense_id', id) : null
  if (old?.error) throw old.error
  if (editing) await supabase.from('expense_splits').delete().eq('expense_id', id)
  const ins = await supabase.from('expense_splits').insert(splits.map((s) => ({ ...s, expense_id: id })))
  if (!ins.error) return
  if (!editing) await supabase.from('splitit_expenses').delete().eq('id', id)
  else if (old?.data?.length) await supabase.from('expense_splits').insert(old.data)
  throw ins.error
}

export async function insertExpense(e: NewExpense) {
  const { splits, id = crypto.randomUUID(), ...row } = e
  await writeExpense(id, row, splits)
}

/** Saves now if online, otherwise queues locally and syncs later. Returns true if queued. */
export async function saveExpense(e: NewExpense): Promise<boolean> {
  if (!navigator.onLine) {
    localStorage.setItem(KEY, JSON.stringify([...read(), { id: crypto.randomUUID(), ...e }]))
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
