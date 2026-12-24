import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmt } from '../lib/money'
import { AnimatedNumber, Avatar, LoadError, Logo, NavBar, Skeleton, ThemeToggle, burst, spring } from '../components/ui'
import PullToRefresh from '../components/PullToRefresh'
import type { Group } from '../lib/types'

const GRADS = ['bg-[#0071e3]', 'bg-[#34c759]', 'bg-[#ff9f0a]', 'bg-[#af52de]', 'bg-[#ff375f]', 'bg-[#5ac8fa]']
type Pay = { group_id: string; paid_by: string; amount: number; expense_splits: { user_id: string; amount: number }[] }
type Set = { group_id: string; from_user: string; to_user: string; amount: number; confirmed?: boolean }

export default function Groups() {
  const { profile, session } = useAuth()
  const me = session!.user.id
  const nav = useNavigate()
  const [groups, setGroups] = useState<Group[]>([])
  const [pays, setPays] = useState<Pay[]>([])
  const [sets, setSets] = useState<Set[]>([])
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [hidden, setHidden] = useState<string[]>([])
  const [showHidden, setShowHidden] = useState(false)

  const load = async () => {
    const [g, e, s] = await Promise.all([
      supabase.from('groups').select('*').order('created_at', { ascending: false }),
      supabase.from('splitit_expenses').select('group_id, paid_by, amount, expense_splits(user_id, amount)'),
      supabase.from('settlements').select('*'),
    ])
    const failed = g.error ?? e.error ?? s.error
    if (failed) return setLoadErr(failed.message)
    setLoadErr('')
    supabase.from('group_members').select('*').eq('user_id', me).then(({ data }) => setHidden((data ?? []).filter((m) => m.archived).map((m) => m.group_id)))
    setGroups(g.data ?? []); setPays((e.data ?? []) as Pay[]); setSets((s.data ?? []) as Set[]); setLoaded(true)
  }
  useEffect(() => {
    load()
    // PWA home-screen shortcut: "Add expense" jumps straight to the last group
    const last = localStorage.getItem('lastGroup')
    if (new URLSearchParams(location.search).get('add') && last) nav(`/g/${last}/add`, { replace: true })
  }, [])

  // Per group: what others owe me (get) and what I owe (give), kept apart so both show on top.
  const sides = useMemo(() => {
    const out: Record<string, { get: number; give: number }> = {}
    const of = (g: string) => (out[g] ??= { get: 0, give: 0 })
    for (const p of pays)
      for (const sp of p.expense_splits) {
        if (p.paid_by === me && sp.user_id !== me) of(p.group_id).get += sp.amount
        if (p.paid_by !== me && sp.user_id === me) of(p.group_id).give += sp.amount
      }
    for (const s of sets) {
      if (s.confirmed === false) continue
      if (s.from_user === me) of(s.group_id).give -= s.amount
      if (s.to_user === me) of(s.group_id).get -= s.amount
    }
    for (const x of Object.values(out)) {
      // Nothing left to pay overall means both sides are done. A side paid past zero moves to the other.
      if (Math.abs(x.get - x.give) < 0.005) x.get = x.give = 0
      else if (x.get < 0) { x.give -= x.get; x.get = 0 }
      else if (x.give < 0) { x.get -= x.give; x.give = 0 }
    }
    return out
  }, [pays, sets, me])
  const nets = Object.fromEntries(Object.entries(sides).map(([g, x]) => [g, x.get - x.give]))
  // Different currencies are never added together: one total for each.
  const totals: Record<string, { get: number; give: number }> = {}
  for (const g of groups) {
    const t = (totals[g.currency] ??= { get: 0, give: 0 })
    t.get += sides[g.id]?.get ?? 0
    t.give += sides[g.id]?.give ?? 0
  }
  const used = Object.entries(totals).filter(([, t]) => t.get + t.give > 0.005)
  const [mainCur, main] = used[0] ?? ['INR', { get: 0, give: 0 }]
  const overall = main.get - main.give
  const others = used.slice(1)
  const signed = (v: number, c: string) => (Math.abs(v) < 0.005 ? fmt(0, c) : `${v > 0 ? '+' : '−'}${fmt(Math.abs(v), c)}`)

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const { error } = await supabase.from('groups').insert({ name: name.trim() })
    if (error) return setErr(error.message)
    setName(''); burst('Group created'); load()
  }

  if (loadErr) return <LoadError message={loadErr} retry={load} />

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="mx-auto max-w-lg px-4 pb-12 pt-2">
      <PullToRefresh onRefresh={load} />
      <NavBar title="SplitIt" left={<Logo size={30} />}
        right={<><ThemeToggle className="!h-9 !w-9 !text-base" /><Link to="/settings" aria-label="Settings">{profile && <Avatar name={profile.name} size={36} />}</Link></>} />
      <header className="mb-4 px-1 pt-12">
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="text-[15px] text-slate-500">{greet}</motion.p>
        <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.06 }} className="text-[34px] font-bold leading-tight tracking-[-0.02em]">{profile?.name ?? 'there'}</motion.h1>
      </header>

      <section className="rise mb-6 px-1" style={{ animationDelay: '.04s' }}>
        <p className="text-[15px] text-slate-500">Overall balance</p>
        <p className="text-[44px] font-bold leading-[1.1] tracking-[-0.02em]">
          {Math.abs(overall) < 0.005 && !others.length ? 'All settled up' : <><span className="text-[32px]">{overall > 0 ? '+' : '−'}</span><AnimatedNumber value={Math.abs(overall)} format={(n) => fmt(n, mainCur)} /></>}
        </p>
        {others.map(([c, t]) => <p key={c} className="text-2xl font-bold">{signed(t.get - t.give, c)}</p>)}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="card !p-3">
            <p className="text-[13px] text-slate-500">You are owed</p>
            <p className="mt-0.5 text-xl font-semibold text-emerald-600">{fmt(main.get, mainCur)}</p>
            {others.map(([c, t]) => <p key={c} className="font-semibold text-emerald-600">{fmt(t.get, c)}</p>)}
          </div>
          <div className="card !p-3">
            <p className="text-[13px] text-slate-500">You owe</p>
            <p className="mt-0.5 text-xl font-semibold text-rose-500">{fmt(main.give, mainCur)}</p>
            {others.map(([c, t]) => <p key={c} className="font-semibold text-rose-500">{fmt(t.give, c)}</p>)}
          </div>
        </div>
      </section>

      <form onSubmit={create} className="rise card mb-6 flex gap-2 !p-2" style={{ animationDelay: '.08s' }}>
        <input className="input !shadow-none" placeholder="Start a new group…" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn !px-5">Create</button>
      </form>
      {err && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}

      <div className="mb-3 flex items-center justify-between px-1">
        <h2 className="text-[22px] font-semibold">Your groups</h2>
        <Link to="/friends" className="btn-ghost !px-4 !py-1.5 text-sm">Friends</Link>
      </div>
      <div className="space-y-3">
        {!loaded && [0, 1, 2].map((i) => <Skeleton key={i} className="h-[88px]" />)}
        {groups.filter((g) => showHidden || !hidden.includes(g.id)).map((g, i) => {
          const n = nets[g.id] ?? 0
          return (
            <motion.div key={g.id} initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.1 + i * 0.06 }} whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }}>
              <Link to={`/g/${g.id}`} className="card flex flex-wrap items-center gap-4">
                <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${GRADS[i % GRADS.length]} text-2xl font-semibold text-white`}>
                  {g.name[0]?.toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[17px] font-bold">{g.name}</div>
                  <div className="text-[13px] text-slate-500">{g.created_by === me ? 'Admin' : 'Member'} · {g.currency}</div>
                </div>
                <div className="text-right">
                  {Math.abs(n) < 0.005 ? <span className="text-sm font-semibold text-slate-400">settled</span> : (
                    <>
                      <div className={`text-[12px] ${n > 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{n > 0 ? 'you get' : 'you owe'}</div>
                      <div className={`font-extrabold ${n > 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{fmt(Math.abs(n), g.currency)}</div>
                    </>
                  )}
                </div>
                {sides[g.id] && sides[g.id].get + sides[g.id].give > 0 && <BalanceBar {...sides[g.id]} cur={g.currency} delay={0.25 + i * 0.06} />}
              </Link>
            </motion.div>
          )
        })}
        {hidden.length > 0 && <button className="w-full py-2 text-sm text-slate-500" onClick={() => setShowHidden(!showHidden)}>{showHidden ? 'Hide archived' : `Show archived (${hidden.length})`}</button>}
        {loaded && !groups.length && (
          <div className="card py-12 text-center">
            <div className="text-4xl">🧾</div>
            <p className="mt-3 font-semibold">No groups yet</p>
            <p className="text-sm text-slate-500">Create one above, then share its link with friends.</p>
          </div>
        )}
      </div>
    </div>
  )
}

/** How much is owed each way in a group: green is owed to you, red is what you owe. */
function BalanceBar({ get, give, cur, delay }: { get: number; give: number; cur: string; delay: number }) {
  const part = (v: number, color: string) => v > 0 && (
    <motion.span className={`h-full rounded-full ${color}`} initial={{ width: 0 }} animate={{ width: `${(v / (get + give)) * 100}%` }} transition={{ ...spring, delay }} />
  )
  return (
    <div className="w-full" role="img" aria-label={`Owed to you ${fmt(get, cur)}, you owe ${fmt(give, cur)}`}>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100">{part(get, 'bg-current text-emerald-600')}{part(give, 'bg-current text-rose-500')}</div>
      <div className="mt-1.5 flex justify-between text-[12px] font-medium">
        <span className="text-emerald-600">{get > 0 && `Owed to you ${fmt(get, cur)}`}</span>
        <span className="text-rose-500">{give > 0 && `You owe ${fmt(give, cur)}`}</span>
      </div>
    </div>
  )
}
