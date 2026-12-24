import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { toast } from './ui'
import type { Group, Member } from '../lib/types'

/** How new expenses in this group are split unless changed, as percentages. */
export default function DefaultSplit({ group, members, names, reload }: { group: Group; members: Member[]; names: Record<string, string>; reload: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(members.map((m) => [m.user_id, String(group.default_split?.[m.user_id] ?? '')])))
  const sum = members.reduce((s, m) => s + (parseFloat(vals[m.user_id]) || 0), 0)

  const save = async (split: Record<string, number> | null) => {
    const { error } = await supabase.from('groups').update({ default_split: split }).eq('id', group.id)
    if (error) return toast(error.message)
    toast(split ? 'Default split saved' : 'Back to equal split'); reload()
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (Math.abs(sum - 100) > 0.01) return toast('Percentages must add up to 100')
    save(Object.fromEntries(members.map((m) => [m.user_id, parseFloat(vals[m.user_id]) || 0]).filter(([, v]) => (v as number) > 0)))
  }

  return (
    <form onSubmit={submit} className="card space-y-2">
      <p className="font-semibold">Default split</p>
      <p className="text-xs text-slate-500">New expenses start with these shares. You can still change each one.</p>
      {members.map((m) => (
        <label key={m.user_id} className="flex items-center gap-3 text-sm">
          <span className="flex-1">{names[m.user_id]}</span>
          <input className="input !w-24 !py-2 text-right" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={vals[m.user_id] ?? ''} onChange={(e) => setVals({ ...vals, [m.user_id]: e.target.value })} />%
        </label>
      ))}
      <div className="flex items-center gap-2">
        <button className="btn flex-1 !py-2 text-sm">Save ({Math.round(sum * 100) / 100}%)</button>
        {group.default_split && <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => save(null)}>Use equal</button>}
      </div>
    </form>
  )
}
