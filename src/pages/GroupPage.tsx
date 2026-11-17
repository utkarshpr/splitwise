import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmt, netBalances, simplify } from '../lib/money'
import type { Expense, Group, Member, Settlement } from '../lib/types'

type Tab = 'expenses' | 'balances' | 'insights' | 'members'
const COLORS = ['#10b981', '#6366f1', '#f59e0b', '#ef4444', '#06b6d4', '#8b5cf6', '#ec4899', '#84cc16', '#f97316', '#64748b']

export default function GroupPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { session } = useAuth()
  const me = session!.user.id
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [settlements, setSettlements] = useState<Settlement[]>([])
  const [tab, setTab] = useState<Tab>('expenses')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const [g, m, e, s] = await Promise.all([
      supabase.from('groups').select('*').eq('id', id).single(),
      supabase.from('group_members').select('*, profiles(id,name)').eq('group_id', id),
      supabase.from('expenses').select('*, expense_splits(*)').eq('group_id', id).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').eq('group_id', id).order('created_at', { ascending: false }),
    ])
    if (g.error) return nav('/', { replace: true })
    setGroup(g.data); setMembers((m.data ?? []) as Member[]); setExpenses((e.data ?? []) as Expense[]); setSettlements(s.data ?? [])
  }, [id, nav])

  useEffect(() => {
    supabase.rpc('run_recurring', { gid: id }).then(() => load())
    const ch = supabase.channel(`group-${id}`)
    for (const table of ['expenses', 'expense_splits', 'settlements', 'group_members'])
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => load())
    ch.subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [id, load])

  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.user_id, m.user_id === me ? 'You' : m.profiles.name])), [members, me])
  const isAdmin = members.find((m) => m.user_id === me)?.role === 'admin'
  const net = useMemo(() => netBalances(expenses, settlements, members.map((m) => m.user_id)), [expenses, settlements, members])
  const plan = useMemo(() => simplify(net), [net])
  const cur = group?.currency ?? 'INR'
  const link = group ? `${location.origin}/join/${group.invite_code}` : ''

  const share = async () => {
    const data = { title: `Join ${group!.name} on SplitIt`, text: `Join "${group!.name}" to split expenses:`, url: link }
    if (navigator.share) { try { await navigator.share(data) } catch { /* cancelled */ } }
    else { await navigator.clipboard.writeText(link); setMsg('Invite link copied!'); setTimeout(() => setMsg(''), 2000) }
  }

  const exportCsv = () => {
    const rows = [['Date', 'Description', 'Category', 'Amount', 'Paid by', 'Split']]
    for (const e of expenses)
      rows.push([e.expense_date, e.description, e.category, String(e.amount), names[e.paid_by] ?? '', e.expense_splits.map((s) => `${names[s.user_id]}:${s.amount}`).join(' | ')])
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `${group!.name}.csv`; a.click()
  }

  const settle = async (from: string, to: string, amount: number) => {
    if (!confirm(`Record that ${names[from]} paid ${names[to]} ${fmt(amount, cur)}?`)) return
    const { error } = await supabase.from('settlements').insert({ group_id: id, from_user: from, to_user: to, amount })
    if (error) setMsg(error.message); else load()
  }

  const delExpense = async (eid: string) => {
    if (!confirm('Delete this expense?')) return
    await supabase.from('expenses').delete().eq('id', eid); load()
  }

  const viewReceipt = async (path: string) => {
    const { data } = await supabase.storage.from('receipts').createSignedUrl(path, 300)
    if (data) window.open(data.signedUrl, '_blank')
  }

  if (!group) return <div className="p-8 text-center text-slate-500">Loading…</div>
  const myNet = net[me] ?? 0

  return (
    <div className="mx-auto max-w-lg pb-24">
      <header className="sticky top-0 z-10 bg-slate-50/95 p-4 backdrop-blur">
        <div className="no-print flex items-center justify-between">
          <Link to="/" className="text-slate-500">‹ Groups</Link>
          <div className="flex gap-2">
            <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={share}>Share</button>
            <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={exportCsv}>CSV</button>
            <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => window.print()}>PDF</button>
          </div>
        </div>
        <h1 className="mt-2 text-2xl font-bold">{group.name}</h1>
        <p className={`text-sm font-medium ${myNet > 0 ? 'text-emerald-600' : myNet < 0 ? 'text-rose-600' : 'text-slate-500'}`}>
          {myNet > 0.005 ? `You are owed ${fmt(myNet, cur)}` : myNet < -0.005 ? `You owe ${fmt(-myNet, cur)}` : 'You are settled up'}
        </p>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        <nav className="no-print mt-3 flex gap-1 rounded-xl bg-slate-200 p-1 text-sm">
          {(['expenses', 'balances', 'insights', 'members'] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-lg py-1.5 capitalize ${tab === t ? 'bg-white font-semibold shadow-sm' : 'text-slate-600'}`}>{t}</button>
          ))}
        </nav>
      </header>

      <main className="space-y-2 px-4">
        {tab === 'expenses' && (
          <>
            {expenses.map((e) => {
              const mine = e.expense_splits.find((s) => s.user_id === me)?.amount ?? 0
              const lent = e.paid_by === me ? e.amount - mine : 0
              return (
                <div key={e.id} className="card">
                  <div className="flex justify-between gap-2">
                    <div>
                      <div className="font-semibold">{e.description}{e.recurring && <span className="ml-2 rounded bg-indigo-100 px-1.5 text-xs text-indigo-700">{e.recurring}</span>}</div>
                      <div className="text-xs text-slate-500">{e.expense_date} · {e.category} · {names[e.paid_by]} paid {fmt(e.amount, cur)}</div>
                    </div>
                    <div className="text-right text-sm">
                      {e.paid_by === me ? <span className="text-emerald-600">you lent<br /><b>{fmt(lent, cur)}</b></span> : mine > 0 ? <span className="text-rose-600">you owe<br /><b>{fmt(mine, cur)}</b></span> : <span className="text-slate-400">not involved</span>}
                    </div>
                  </div>
                  {e.notes && <p className="mt-1 text-xs text-slate-500">{e.notes}</p>}
                  <div className="no-print mt-2 flex gap-3 text-xs text-slate-500">
                    {e.receipt_path && <button className="underline" onClick={() => viewReceipt(e.receipt_path!)}>Receipt</button>}
                    {(e.created_by === me || isAdmin) && <button className="underline text-rose-600" onClick={() => delExpense(e.id)}>Delete</button>}
                  </div>
                </div>
              )
            })}
            {settlements.map((s) => (
              <div key={s.id} className="card text-sm text-slate-600">
                💸 {names[s.from_user]} paid {names[s.to_user]} <b>{fmt(s.amount, cur)}</b> <span className="text-xs">({s.settled_on})</span>
              </div>
            ))}
            {!expenses.length && !settlements.length && <p className="py-10 text-center text-slate-500">No expenses yet. Tap + to add one.</p>}
          </>
        )}

        {tab === 'balances' && (
          <>
            <div className="card">
              {members.map((m) => (
                <div key={m.user_id} className="flex justify-between py-1.5">
                  <span>{names[m.user_id]}</span>
                  <b className={net[m.user_id] > 0.005 ? 'text-emerald-600' : net[m.user_id] < -0.005 ? 'text-rose-600' : 'text-slate-400'}>
                    {net[m.user_id] > 0.005 ? `gets ${fmt(net[m.user_id], cur)}` : net[m.user_id] < -0.005 ? `owes ${fmt(-net[m.user_id], cur)}` : 'settled'}
                  </b>
                </div>
              ))}
            </div>
            <h2 className="pt-2 font-semibold">Simplified payments</h2>
            {plan.map((p, i) => (
              <div key={i} className="card flex items-center justify-between">
                <span>{names[p.from]} → {names[p.to]}: <b>{fmt(p.amount, cur)}</b></span>
                <button className="btn !py-1.5 text-sm" onClick={() => settle(p.from, p.to, p.amount)}>Settle</button>
              </div>
            ))}
            {!plan.length && <p className="py-6 text-center text-slate-500">Everyone is settled up 🎉</p>}
          </>
        )}

        {tab === 'insights' && <Insights expenses={expenses} names={names} cur={cur} />}

        {tab === 'members' && (
          <>
            <div className="card space-y-1">
              <p className="text-sm font-medium">Invite link</p>
              <input className="input text-xs" readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="flex gap-2 pt-1">
                <button className="btn !py-1.5 text-sm" onClick={share}>Share link</button>
                {isAdmin && (
                  <button className="btn-ghost !py-1.5 text-sm" onClick={async () => {
                    if (!confirm('Old link will stop working. Continue?')) return
                    await supabase.rpc('regenerate_invite', { gid: id }); load()
                  }}>Reset link</button>
                )}
              </div>
            </div>
            {members.map((m) => (
              <div key={m.user_id} className="card flex items-center justify-between">
                <span>{names[m.user_id]} {m.role === 'admin' && <span className="ml-1 rounded bg-emerald-100 px-1.5 text-xs text-emerald-700">admin</span>}</span>
                {isAdmin && m.user_id !== me && (
                  <button className="text-sm text-rose-600 underline" onClick={async () => {
                    if (confirm(`Remove ${m.profiles.name}?`)) { await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', m.user_id); load() }
                  }}>Remove</button>
                )}
              </div>
            ))}
            {isAdmin ? (
              <button className="btn-ghost w-full !text-rose-600" onClick={async () => {
                if (confirm('Delete this group and all its expenses forever?')) { await supabase.from('groups').delete().eq('id', id); nav('/') }
              }}>Delete group</button>
            ) : (
              <button className="btn-ghost w-full" onClick={async () => {
                if (confirm('Leave this group?')) { await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', me); nav('/') }
              }}>Leave group</button>
            )}
          </>
        )}
      </main>

      <Link to={`/g/${id}/add`} className="no-print fixed bottom-6 right-6 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-3xl text-white shadow-lg" aria-label="Add expense">+</Link>
    </div>
  )
}

function Insights({ expenses, names, cur }: { expenses: Expense[]; names: Record<string, string>; cur: string }) {
  const byCat = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { m[e.category] = (m[e.category] ?? 0) + e.amount })
    return Object.entries(m).map(([name, value]) => ({ name, value }))
  }, [expenses])
  const byMonth = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { const k = e.expense_date.slice(0, 7); m[k] = (m[k] ?? 0) + e.amount })
    return Object.entries(m).sort().map(([month, total]) => ({ month, total }))
  }, [expenses])
  const byPayer = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { m[e.paid_by] = (m[e.paid_by] ?? 0) + e.amount })
    return Object.entries(m)
  }, [expenses])
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  if (!expenses.length) return <p className="py-10 text-center text-slate-500">Add expenses to see insights.</p>
  return (
    <>
      <div className="card text-center"><p className="text-sm text-slate-500">Total spent</p><p className="text-2xl font-bold">{fmt(total, cur)}</p></div>
      <div className="card">
        <p className="mb-1 font-semibold">By category</p>
        <ResponsiveContainer width="100%" height={200}>
          <PieChart><Pie data={byCat} dataKey="value" nameKey="name" outerRadius={80} label={(d) => d.name}>{byCat.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v) => fmt(Number(v), cur)} /></PieChart>
        </ResponsiveContainer>
      </div>
      <div className="card">
        <p className="mb-1 font-semibold">By month</p>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={byMonth}><XAxis dataKey="month" fontSize={11} /><Tooltip formatter={(v) => fmt(Number(v), cur)} /><Bar dataKey="total" fill="#10b981" radius={[6, 6, 0, 0]} /></BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card">
        <p className="mb-1 font-semibold">Who paid</p>
        {byPayer.map(([u, v]) => <div key={u} className="flex justify-between py-0.5 text-sm"><span>{names[u]}</span><b>{fmt(v, cur)}</b></div>)}
      </div>
    </>
  )
}
