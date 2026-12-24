import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmt, netBalances, simplify } from '../lib/money'
import { localDate } from '../lib/date'
import { Avatar, Ico, LoadError, toast } from '../components/ui'
import type { Expense, Group, Member, Settlement } from '../lib/types'

type Debt = { group: Group; from: string; to: string; amount: number }
type Friend = { key: string; name: string; cur: string; total: number; debts: Debt[] }

/** One total per person across every group, built from each group's suggested payments. */
export default function Friends() {
  const { session } = useAuth()
  const me = session!.user.id
  const nav = useNavigate()
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [err, setErr] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState('')

  const load = async () => {
    const [g, m, e, s] = await Promise.all([
      supabase.from('groups').select('*'),
      supabase.from('group_members').select('*, profiles(id,name)'),
      supabase.from('splitit_expenses').select('*, expense_splits(*)'),
      supabase.from('settlements').select('*'),
    ])
    const failed = g.error ?? m.error ?? e.error ?? s.error
    if (failed) return setErr(failed.message)
    setErr('')
    const members = (m.data ?? []) as Member[]
    const out: Record<string, Friend> = {}
    for (const group of (g.data ?? []) as Group[]) {
      const inGroup = members.filter((x) => x.group_id === group.id)
      const net = netBalances(
        ((e.data ?? []) as (Expense & { group_id: string })[]).filter((x) => x.group_id === group.id),
        ((s.data ?? []) as Settlement[]).filter((x) => x.group_id === group.id),
        inGroup.map((x) => x.user_id),
      )
      for (const p of simplify(net)) {
        if (p.from !== me && p.to !== me) continue
        const other = p.from === me ? p.to : p.from
        const f = (out[other + group.currency] ??= { key: other + group.currency, name: inGroup.find((x) => x.user_id === other)?.profiles.name ?? 'Someone', cur: group.currency, total: 0, debts: [] })
        f.total += p.to === me ? p.amount : -p.amount
        f.debts.push({ group, ...p })
      }
    }
    setFriends(Object.values(out).sort((a, b) => Math.abs(b.total) - Math.abs(a.total)))
  }
  useEffect(() => { load() }, [])

  const settleAll = async (f: Friend) => {
    const what = f.total > 0 ? `${f.name} paid you ${fmt(f.total, f.cur)}` : `you paid ${f.name} ${fmt(-f.total, f.cur)}`
    if (!confirm(`Record that ${what}? This settles ${f.debts.length} group(s).`)) return
    setBusy(f.key)
    // One insert, so either every group is settled or none is.
    const { error } = await supabase.from('settlements').insert(f.debts.map((d) => ({ group_id: d.group.id, from_user: d.from, to_user: d.to, amount: d.amount, settled_on: localDate() })))
    setBusy('')
    if (error) return toast(error.message)
    toast(f.total > 0 ? 'Settled up' : `Recorded. ${f.name} may need to confirm`); load()
  }

  const addFriend = async (e: React.FormEvent) => {
    e.preventDefault()
    const nm = name.trim()
    if (!nm) return
    const { data, error } = await supabase.from('groups').insert({ name: nm }).select('id').single()
    if (error) return toast(error.message)
    const added = await supabase.rpc('add_ghost_member', { gid: data.id, nm })
    if (added.error) return toast(added.error.message)
    nav(`/g/${data.id}/add`)
  }

  if (err) return <LoadError message={err} retry={load} />
  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-16 pt-4">
      <div className="flex items-center gap-3">
        <Link to="/" className="flex h-10 w-10 items-center justify-center rounded-full bg-white ring-1 ring-[var(--border)]" aria-label="Back"><Ico n="back" /></Link>
        <h1 className="text-xl font-extrabold tracking-tight">Friends</h1>
      </div>

      <form onSubmit={addFriend} className="card flex gap-2 !p-2">
        <input className="input" placeholder="Split with one friend, no group…" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn !px-4">Add</button>
      </form>

      {!friends && <p className="card text-sm text-slate-500">Loading…</p>}
      {friends && !friends.length && <p className="card py-8 text-center text-sm text-slate-500">Nothing to pay either way.</p>}
      {friends?.map((f) => (
        <div key={f.key} className="card space-y-2">
          <div className="flex items-center gap-3">
            <Avatar name={f.name} size={40} />
            <span className="flex-1 font-semibold">{f.name}</span>
            <div className={`text-right ${f.total > 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
              <div className="text-xs">{f.total > 0 ? 'owes you' : 'you owe'}</div>
              <b>{fmt(Math.abs(f.total), f.cur)}</b>
            </div>
          </div>
          {f.debts.map((d) => (
            <Link key={d.group.id} to={`/g/${d.group.id}`} className="flex justify-between text-sm text-slate-500">
              <span>{d.group.name}</span><span>{d.to === me ? '+' : '−'}{fmt(d.amount, f.cur)}</span>
            </Link>
          ))}
          <button className="btn-ghost w-full !py-2 text-sm" disabled={busy === f.key} onClick={() => settleAll(f)}>{busy === f.key ? 'Saving…' : 'Settle all'}</button>
        </div>
      ))}
    </div>
  )
}
