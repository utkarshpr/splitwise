import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmt } from '../lib/money'
import { toast } from './ui'

type Row = { id: string; deleted_at: string; expense: { description: string; amount: number } }

export default function Deleted({ groupId, cur, onRestored }: { groupId: string; cur: string; onRestored: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('deleted_expenses').select('*').eq('group_id', groupId).order('deleted_at', { ascending: false }).limit(50)
    if (error) setErr(error.message); else setRows(data as Row[])
  }, [groupId])
  useEffect(() => { load() }, [load])

  const restore = async (eid: string) => {
    const { error } = await supabase.rpc('restore_expense', { eid })
    if (error) return toast(error.message)
    toast('Expense restored'); load(); onRestored()
  }

  if (err) return <p className="card text-sm text-slate-500">Couldn’t load deleted expenses: {err}</p>
  if (!rows) return <p className="card text-sm text-slate-500">Loading…</p>
  if (!rows.length) return <p className="card py-8 text-center text-sm text-slate-500">Nothing deleted. Expenses you delete from now on can be brought back here.</p>
  return (
    <div className="card divide-y divide-slate-100 !p-1">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{r.expense.description}</div>
            <div className="text-xs text-slate-500">{fmt(r.expense.amount, cur)} · deleted {new Date(r.deleted_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
          </div>
          <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => restore(r.id)}>Restore</button>
        </div>
      ))}
    </div>
  )
}
