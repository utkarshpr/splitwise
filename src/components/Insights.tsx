import { useMemo, useState } from 'react'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { motion } from 'motion/react'
import { supabase } from '../lib/supabase'
import { fmt } from '../lib/money'
import { localDate } from '../lib/date'
import Recap from './Recap'
import { AnimatedNumber, Avatar, CatIcon, Ico, spring, toast } from './ui'
import type { Expense, Group } from '../lib/types'

const COLORS = ['#0071e3', '#34c759', '#ff9f0a', '#af52de', '#ff375f', '#5ac8fa', '#ffd60a', '#8e8e93', '#30b0c7', '#a2845e']
const CURS = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB']

function BudgetRing({ pct }: { pct: number }) {
  const r = 44, c = 2 * Math.PI * r
  const color = pct >= 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : '#10b981'
  return (
    <svg width="108" height="108" viewBox="0 0 108 108" className="-rotate-90">
      <circle cx="54" cy="54" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200" />
      <motion.circle cx="54" cy="54" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c}
        initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(pct, 100) / 100) }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
    </svg>
  )
}

export default function Insights({ expenses, names, cur, group, isAdmin, reload }: { expenses: Expense[]; names: Record<string, string>; cur: string; group: Group; isAdmin: boolean; reload: () => void }) {
  const [recap, setRecap] = useState(false)
  const now = new Date()
  const monthKey = localDate(now).slice(0, 7)
  const monthSpend = expenses.filter((e) => e.expense_date.startsWith(monthKey)).reduce((s, e) => s + e.amount, 0)
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const forecast = (monthSpend / Math.max(now.getDate(), 1)) * dim
  const budget = group.budget_monthly ?? 0
  const pct = budget > 0 ? (monthSpend / budget) * 100 : 0
  const [budgetInput, setBudgetInput] = useState(budget ? String(budget) : '')
  const saveBudget = async () => {
    const v = parseFloat(budgetInput)
    const { error } = await supabase.from('groups').update({ budget_monthly: v > 0 ? v : null }).eq('id', group.id)
    if (error) toast(error.message); else { toast('Budget saved'); reload() }
  }
  const setCurrency = async (c: string) => {
    const { error } = await supabase.from('groups').update({ currency: c }).eq('id', group.id)
    if (error) toast(error.message); else { toast(`Group currency → ${c}`); reload() }
  }
  const smart = useMemo(() => {
    if (!expenses.length) return []
    const out: { icon: string; text: string }[] = []
    const byCat: Record<string, number> = {}
    expenses.forEach((e) => { byCat[e.category] = (byCat[e.category] ?? 0) + e.amount })
    const tot = expenses.reduce((s, e) => s + e.amount, 0)
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0]
    out.push({ icon: '🏆', text: `${top[0][0].toUpperCase() + top[0].slice(1)} is your biggest category — ${Math.round((top[1] / tot) * 100)}% of all spending.` })
    const big = [...expenses].sort((a, b) => b.amount - a.amount)[0]
    out.push({ icon: '💎', text: `Biggest expense: “${big.description}” at ${fmt(big.amount, cur)}.` })
    const wk = expenses.filter((e) => [0, 6].includes(new Date(e.expense_date + 'T00:00').getDay()))
    const wd = expenses.filter((e) => ![0, 6].includes(new Date(e.expense_date + 'T00:00').getDay()))
    if (wk.length && wd.length) {
      const a = wk.reduce((s, e) => s + e.amount, 0) / wk.length, b = wd.reduce((s, e) => s + e.amount, 0) / wd.length
      out.push({ icon: '📅', text: a > b ? `Weekend expenses average ${Math.round((a / b - 1) * 100)}% more than weekdays.` : `Weekday expenses average ${Math.round((b / a - 1) * 100)}% more than weekends.` })
    }
    const payers: Record<string, number> = {}
    expenses.forEach((e) => { payers[e.paid_by] = (payers[e.paid_by] ?? 0) + 1 })
    const p = Object.entries(payers).sort((a, b) => b[1] - a[1])[0]
    out.push({ icon: '💳', text: `${names[p[0]]} ${p[0] === Object.keys(names).find((k) => names[k] === 'You') ? 'usually pay' : 'usually pays'} — ${p[1]} of ${expenses.length} expenses.` })
    return out
  }, [expenses, names, cur])
  const byCat = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { m[e.category] = (m[e.category] ?? 0) + e.amount })
    return Object.entries(m).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  }, [expenses])
  const byMonth = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { const k = e.expense_date.slice(0, 7); m[k] = (m[k] ?? 0) + e.amount })
    return Object.entries(m).sort().map(([month, total]) => ({ month, total }))
  }, [expenses])
  const byPayer = useMemo(() => {
    const m: Record<string, number> = {}
    expenses.forEach((e) => { m[e.paid_by] = (m[e.paid_by] ?? 0) + e.amount })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }, [expenses])
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  if (!expenses.length) return (
    <div className="card py-12 text-center">
      <div className="text-4xl">📊</div><p className="mt-2 font-semibold">Nothing to show yet</p><p className="text-sm text-slate-500">Add expenses to see insights.</p>
      {isAdmin && (
        <label className="mt-4 block text-sm text-slate-500">Group currency (fixed after the first expense)
          <select className="input mx-auto mt-1 !w-28 !py-2" value={group.currency} onChange={(e) => setCurrency(e.target.value)}>{CURS.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      )}
    </div>
  )
  return (
    <>
      {expenses.some((e) => e.amount > 0) && <button className="btn w-full" onClick={() => setRecap(true)}>▶ Play monthly recap</button>}
      {recap && <Recap expenses={expenses.filter((e) => e.amount > 0)} names={names} cur={cur} onClose={() => setRecap(false)} />}
      <div className="card rise">
        <div className="flex items-center gap-4">
          {budget > 0 ? (
            <div className="relative shrink-0"><BudgetRing pct={pct} /><div className="absolute inset-0 flex items-center justify-center text-lg font-extrabold">{Math.round(pct)}%</div></div>
          ) : <div className="flex h-[108px] w-[108px] shrink-0 items-center justify-center rounded-full bg-slate-100 text-3xl">🎯</div>}
          <div className="min-w-0 flex-1">
            <p className="font-bold">Monthly budget</p>
            {budget > 0 ? (
              <>
                <p className="text-sm text-slate-500">{fmt(monthSpend, cur)} of {fmt(budget, cur)} this month</p>
                <p className={`mt-1 text-sm font-semibold ${pct >= 100 ? 'text-rose-500' : pct >= 80 ? 'text-amber-500' : 'text-emerald-600'}`}>
                  {pct >= 100 ? `Over by ${fmt(monthSpend - budget, cur)}` : pct >= 80 ? `Careful — only ${fmt(budget - monthSpend, cur)} left` : `${fmt(budget - monthSpend, cur)} left`}
                </p>
                <p className="text-xs text-slate-400">On pace for {fmt(forecast, cur)} by month end</p>
              </>
            ) : <p className="text-sm text-slate-500">{isAdmin ? 'Set a limit to track this month.' : 'No budget set.'}</p>}
          </div>
        </div>
        {isAdmin && (
          <div className="mt-3 flex gap-2">
            <input className="input !py-2" type="number" inputMode="decimal" placeholder="Monthly budget" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} />
            <button className="btn !px-4 !py-2 text-sm" onClick={saveBudget}>Save</button>
            <select aria-label="Group currency" disabled title="Fixed once the group has expenses" className="input !w-24 !py-2 opacity-60" value={group.currency} onChange={(e) => setCurrency(e.target.value)}>{CURS.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
        )}
      </div>
      {smart.map((x, i) => (
        <motion.div key={i} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: i * 0.07 }} className="card flex items-start gap-3 !py-3">
          <span className="text-2xl">{x.icon}</span><p className="text-sm">{x.text}</p>
        </motion.div>
      ))}
      <div className="card rise text-center"><p className="text-sm text-slate-500">Total spent</p><p className="text-3xl font-extrabold tracking-tight"><AnimatedNumber value={total} format={(n) => fmt(n, cur)} /></p></div>
      <div className="card rise">
        <p className="mb-2 font-bold">By category</p>
        <ResponsiveContainer width="100%" height={190}>
          <PieChart><Pie data={byCat} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3} stroke="none">{byCat.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v) => fmt(Number(v), cur)} /></PieChart>
        </ResponsiveContainer>
        <div className="mt-1 space-y-1.5">
          {byCat.map((c, i) => (
            <div key={c.name} className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              <span className="flex-1 capitalize">{c.name}</span>
              <span className="text-slate-400">{Math.round((c.value / total) * 100)}%</span>
              <b>{fmt(c.value, cur)}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="card rise">
        <p className="mb-2 font-bold">By month</p>
        <ResponsiveContainer width="100%" height={170}>
          <BarChart data={byMonth}><XAxis dataKey="month" fontSize={11} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => fmt(Number(v), cur)} cursor={{ fill: 'rgba(0,113,227,.08)' }} /><Bar dataKey="total" fill="var(--primary-solid)" radius={[8, 8, 0, 0]} /></BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card rise">
        <p className="mb-2 font-bold">Who paid</p>
        {byPayer.map(([u, v]) => <div key={u} className="flex items-center gap-3 py-1.5"><Avatar name={names[u] ?? '?'} size={32} /><span className="flex-1">{names[u]}</span><b>{fmt(v, cur)}</b></div>)}
      </div>
    </>
  )
}
