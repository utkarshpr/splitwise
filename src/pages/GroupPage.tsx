import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmt, netBalances, simplify, upiLink } from '../lib/money'
import { describe } from '../lib/activity'
import ExpenseSheet from '../components/ExpenseSheet'
import { motion } from 'motion/react'
import { AnimatedNumber, Avatar, CatIcon, Icon, Skeleton, burst, spring, toast } from '../components/ui'
import type { Activity, Expense, Group, Member, Settlement } from '../lib/types'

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
  const [openId, setOpenId] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'activity'>('list')
  const [activity, setActivity] = useState<Activity[]>([])
  const [ghostName, setGhostName] = useState('')

  const load = useCallback(async () => {
    const [g, m, e, s, ac] = await Promise.all([
      supabase.from('groups').select('*').eq('id', id).single(),
      supabase.from('group_members').select('*, profiles(id,name,upi_id,is_ghost)').eq('group_id', id),
      supabase.from('expenses').select('*, expense_splits(*)').eq('group_id', id).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').eq('group_id', id).order('created_at', { ascending: false }),
      supabase.from('activity').select('*').eq('group_id', id).order('created_at', { ascending: false }).limit(60),
    ])
    if (g.error) return nav('/', { replace: true })
    setGroup(g.data); setMembers((m.data ?? []) as Member[]); setExpenses((e.data ?? []) as Expense[]); setSettlements(s.data ?? []); setActivity((ac.data ?? []) as Activity[])
  }, [id, nav])

  useEffect(() => {
    localStorage.setItem('lastGroup', id!)
    supabase.rpc('run_recurring', { gid: id }).then(() => load())
    const ch = supabase.channel(`group-${id}`)
    for (const table of ['expenses', 'expense_splits', 'settlements', 'group_members', 'activity'])
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => load())
    ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity', filter: `group_id=eq.${id}` }, (p) => {
      const a = p.new as Activity
      if (a.actor === me || document.visibilityState === 'visible' || !('Notification' in window) || Notification.permission !== 'granted') return
      new Notification('SplitIt', { body: describeRef.current(a), icon: '/icon-192.png' })
    })
    ch.subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [id, load, me])

  const names = useMemo(() => Object.fromEntries(members.map((m) => [m.user_id, m.user_id === me ? 'You' : m.profiles.name])), [members, me])
  const isAdmin = members.find((m) => m.user_id === me)?.role === 'admin'
  const net = useMemo(() => netBalances(expenses, settlements, members.map((m) => m.user_id)), [expenses, settlements, members])
  const plan = useMemo(() => simplify(net), [net])
  const cur = group?.currency ?? 'INR'
  const nameOf = (u?: string | null) => (u ? names[u] ?? 'Someone' : 'Someone')
  const describeRef = useRef<(a: Activity) => string>(() => '')
  describeRef.current = (a: Activity) => { const d = describe(a, nameOf, cur); return d.text }
  const link = group ? `${location.origin}/join/${group.invite_code}` : ''

  const share = async () => {
    const data = { title: `Join ${group!.name} on SplitIt`, text: `Join "${group!.name}" to split expenses:`, url: link }
    if (navigator.share) { try { await navigator.share(data) } catch { /* cancelled */ } }
    else { await navigator.clipboard.writeText(link); toast('Invite link copied 🔗') }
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
    if (error) toast(error.message); else { burst(); toast('Settled up 🎉'); load() }
  }

  const remind = (from: string, amount: number) => {
    const mine = members.find((m) => m.user_id === me)?.profiles.upi_id
    const text = `Hey ${nameOf(from)}, a gentle reminder 🙂 you owe me ${fmt(amount, cur)} in “${group!.name}” on SplitIt.` + (mine ? `\nPay via UPI: ${mine}` : '')
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }
  const setRole = async (uid: string, role: 'admin' | 'member') => {
    const { error } = await supabase.rpc('set_member_role', { gid: id, uid, new_role: role })
    if (error) toast(error.message); else { toast(role === 'admin' ? 'Made admin 👑' : 'Admin removed'); load() }
  }
  const addGhost = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ghostName.trim()) return
    const { error } = await supabase.rpc('add_ghost_member', { gid: id, nm: ghostName })
    if (error) return toast(error.message)
    setGhostName(''); toast('Friend added'); load()
  }
  const claim = async (ghost: string, nm: string) => {
    if (!confirm(`Merge “${nm}” into your account? Their expenses become yours.`)) return
    const { error } = await supabase.rpc('claim_ghost', { gid: id, ghost })
    if (error) toast(error.message); else { toast('Merged ✅'); load() }
  }

  const delExpense = async (eid: string) => {
    if (!confirm('Delete this expense?')) return
    await supabase.from('expenses').delete().eq('id', eid); load()
  }

  const viewReceipt = async (path: string) => {
    const { data } = await supabase.storage.from('receipts').createSignedUrl(path, 300)
    if (data) window.open(data.signedUrl, '_blank')
  }

  if (!group) return (
    <div className="mx-auto max-w-lg space-y-4 p-3">
      <Skeleton className="h-52 !rounded-[2rem]" /><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" />
    </div>
  )
  const myNet = net[me] ?? 0
  const status = myNet > 0.005 ? `You are owed ${fmt(myNet, cur)}` : myNet < -0.005 ? `You owe ${fmt(-myNet, cur)}` : 'You are all settled up'
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  const grouped = expenses.reduce<Record<string, Expense[]>>((acc, e) => { (acc[e.expense_date] ??= []).push(e); return acc }, {})
  const dateLabel = (d: string) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const tabs: { key: Tab; label: string; icon: ReactElement }[] = [
    { key: 'expenses', label: 'Expenses', icon: Icon.list },
    { key: 'balances', label: 'Balances', icon: Icon.scale },
    { key: 'insights', label: 'Insights', icon: Icon.chart },
    { key: 'members', label: 'People', icon: Icon.users },
  ]

  return (
    <div className="mx-auto max-w-lg pb-32">
      <div className="p-3 pb-0">
        <section className="rise hero-anim relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 p-5 text-white shadow-xl shadow-emerald-600/20">
          <div className="float-a pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10" />
          <div className="float-b pointer-events-none absolute -bottom-12 -left-6 h-32 w-32 rounded-full bg-white/10" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <Link to="/" className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 backdrop-blur" aria-label="Back">{Icon.back}</Link>
              <div className="flex -space-x-2">
                {members.slice(0, 5).map((m) => <Avatar key={m.user_id} name={m.profiles.name} size={30} ring />)}
                {members.length > 5 && <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-white/30 text-xs font-semibold ring-2 ring-white">+{members.length - 5}</span>}
              </div>
            </div>
            <h1 className="mt-5 text-2xl font-extrabold tracking-tight">{group.name}</h1>
            <p className="mt-1 text-sm text-white/75">{myNet > 0.005 ? 'You are owed' : myNet < -0.005 ? 'You owe' : 'Balance'}</p>
            <p className="text-4xl font-extrabold tracking-tight">{myNet > 0.005 || myNet < -0.005 ? <AnimatedNumber value={Math.abs(myNet)} format={(n) => fmt(n, cur)} /> : 'Settled ✓'}</p>
            <p className="mt-1 text-xs text-white/70 print:hidden">{members.length} people · {fmt(total, cur)} spent in total</p>
            <p className="hidden print:block">{status}</p>
            <div className="no-print mt-4 flex flex-wrap gap-2">
              <button className="chip" onClick={share}>{Icon.share} Share</button>
              <button className="chip" onClick={exportCsv}>{Icon.download} CSV</button>
              <button className="chip" onClick={() => window.print()}>{Icon.download} PDF</button>
            </div>
          </div>
        </section>
      </div>

      <motion.main key={tab} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }} className="space-y-3 px-4 pt-5">
        {tab === 'expenses' && (
          <>
            <div className="no-print flex gap-1 rounded-2xl bg-slate-100 p-1 text-sm">
              {(['list', 'activity'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={`relative flex-1 rounded-xl py-1.5 font-semibold ${view === v ? 'text-emerald-600' : 'text-slate-500'}`}>
                  {view === v && <motion.span layoutId="viewpill" transition={spring} className="absolute inset-0 rounded-xl bg-white shadow" />}
                  <span className="relative">{v === 'list' ? 'Expenses' : 'Activity'}</span>
                </button>
              ))}
            </div>
            {view === 'activity' ? (
              <div className="card rise divide-y divide-slate-100 !p-1">
                {activity.map((a) => {
                  const d = describe(a, nameOf, cur)
                  return (
                    <div key={a.id} className="flex items-start gap-3 p-3">
                      <span className="mt-0.5 text-xl">{d.icon}</span>
                      <div className="min-w-0 flex-1 text-sm">{d.text}<div className="text-xs text-slate-400">{new Date(a.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div></div>
                    </div>
                  )
                })}
                {!activity.length && <p className="p-6 text-center text-sm text-slate-500">No activity yet.</p>}
              </div>
            ) : (<>
            {Object.entries(grouped).map(([d, list]) => (
              <div key={d} className="rise">
                <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{dateLabel(d)}</p>
                <div className="card divide-y divide-slate-100 !p-1">
                  {list.map((e, ei) => {
                    const mine = e.expense_splits.find((s) => s.user_id === me)?.amount ?? 0
                    const lent = e.paid_by === me ? e.amount - mine : 0
                    return (
                      <div key={e.id} onClick={() => setOpenId(e.id)} className="rise cursor-pointer rounded-2xl p-3 transition active:bg-slate-50" style={{ animationDelay: `${Math.min(ei, 8) * 0.05}s` }}>
                        <div className="flex items-center gap-3">
                          <CatIcon category={e.category} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">
                              {e.description}
                              {e.recurring && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-600">{e.recurring}</span>}
                            </div>
                            <div className="truncate text-xs text-slate-500">{names[e.paid_by]} paid {fmt(e.amount, cur)}</div>
                          </div>
                          <div className="text-right">
                            {e.paid_by === me ? (
                              <><div className="text-[11px] font-medium text-emerald-600">you lent</div><div className="font-bold text-emerald-600">{fmt(lent, cur)}</div></>
                            ) : mine > 0 ? (
                              <><div className="text-[11px] font-medium text-rose-500">you owe</div><div className="font-bold text-rose-500">{fmt(mine, cur)}</div></>
                            ) : <div className="text-xs text-slate-400">not involved</div>}
                          </div>
                        </div>
                        {e.notes && <p className="mt-1 truncate pl-14 text-xs text-slate-500">{e.notes}</p>}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
            {settlements.length > 0 && <p className="px-1 pt-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Payments</p>}
            {settlements.map((s) => (
              <div key={s.id} className="card flex items-center gap-3 !py-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-xl">💸</span>
                <div className="flex-1 text-sm"><b>{names[s.from_user]}</b> paid <b>{names[s.to_user]}</b><div className="text-xs text-slate-500">{dateLabel(s.settled_on)}</div></div>
                <b className="text-emerald-600">{fmt(s.amount, cur)}</b>
              </div>
            ))}
            {!expenses.length && !settlements.length && (
              <div className="card py-12 text-center"><div className="text-4xl">🧾</div><p className="mt-3 font-semibold">No expenses yet</p><p className="text-sm text-slate-500">Tap the + button to add the first one.</p></div>
            )}
          </>)}
          </>
        )}

        {tab === 'balances' && (
          <>
            <div className="card rise divide-y divide-slate-100 !p-1">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center gap-3 p-3">
                  <Avatar name={m.profiles.name} size={40} />
                  <span className="flex-1 font-medium">{names[m.user_id]}</span>
                  <b className={net[m.user_id] > 0.005 ? 'text-emerald-600' : net[m.user_id] < -0.005 ? 'text-rose-500' : 'text-slate-400'}>
                    {net[m.user_id] > 0.005 ? `gets ${fmt(net[m.user_id], cur)}` : net[m.user_id] < -0.005 ? `owes ${fmt(-net[m.user_id], cur)}` : 'settled'}
                  </b>
                </div>
              ))}
            </div>
            <p className="px-1 pt-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Suggested payments</p>
            {plan.map((p, i) => (
              <div key={i} className="card rise flex items-center gap-3">
                <div className="flex -space-x-2">
                  <Avatar name={members.find((m) => m.user_id === p.from)?.profiles.name ?? '?'} size={36} ring />
                  <Avatar name={members.find((m) => m.user_id === p.to)?.profiles.name ?? '?'} size={36} ring />
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate"><b>{names[p.from]}</b> → <b>{names[p.to]}</b></div>
                  <div className="font-bold text-emerald-600">{fmt(p.amount, cur)}</div>
                </div>
                <div className="flex flex-col gap-1.5">
                  {p.from === me && members.find((m) => m.user_id === p.to)?.profiles.upi_id && (
                    <a className="btn-ghost !px-3 !py-1.5 text-sm" href={upiLink(members.find((m) => m.user_id === p.to)!.profiles.upi_id!, nameOf(p.to), p.amount, `SplitIt ${group.name}`)}>Pay UPI</a>
                  )}
                  {p.to === me && <button className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => remind(p.from, p.amount)}>Remind</button>}
                  <button className="btn !px-4 !py-1.5 text-sm" onClick={() => settle(p.from, p.to, p.amount)}>Settle</button>
                </div>
              </div>
            ))}
            {!plan.length && <div className="card py-10 text-center"><div className="text-4xl">🎉</div><p className="mt-2 font-semibold">Everyone is settled up</p></div>}
          </>
        )}

        {tab === 'insights' && <Insights expenses={expenses} names={names} cur={cur} group={group} isAdmin={!!isAdmin} reload={load} />}

        {tab === 'members' && (
          <>
            <div className="rise rounded-3xl bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white shadow-xl shadow-slate-900/20">
              <p className="text-sm font-semibold">Invite friends</p>
              <p className="mb-3 text-xs text-white/60">Anyone with this link can open it in a browser and join. No install needed.</p>
              <input className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white/90 outline-none ring-1 ring-white/10" readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="mt-3 flex gap-2">
                <button className="btn !py-2 text-sm" onClick={share}>{Icon.share} Share link</button>
                {isAdmin && (
                  <button className="chip" onClick={async () => {
                    if (!confirm('Old link will stop working. Continue?')) return
                    await supabase.rpc('regenerate_invite', { gid: id }); load()
                  }}>Reset link</button>
                )}
              </div>
            </div>
            <div className="card divide-y divide-slate-100 !p-1">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center gap-3 p-3">
                  <Avatar name={m.profiles.name} size={40} />
                  <span className="flex-1 font-medium">{names[m.user_id]}</span>
                  {m.role === 'admin' && <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">Admin</span>}
                  {m.profiles.is_ghost && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">no login</span>}
                  {m.profiles.is_ghost && <button className="text-sm font-medium text-emerald-600" onClick={() => claim(m.user_id, m.profiles.name)}>This is me</button>}
                  {isAdmin && !m.profiles.is_ghost && m.user_id !== me && (
                    <button className="text-sm font-medium text-indigo-600" onClick={() => setRole(m.user_id, m.role === 'admin' ? 'member' : 'admin')}>{m.role === 'admin' ? 'Demote' : 'Make admin'}</button>
                  )}
                  {isAdmin && m.user_id !== me && (
                    <button className="text-sm font-medium text-rose-500" onClick={async () => {
                      if (confirm(`Remove ${m.profiles.name}?`)) { await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', m.user_id); load() }
                    }}>Remove</button>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={addGhost} className="card flex gap-2 !p-2">
              <input className="input !bg-transparent !ring-0" placeholder="Add a friend by name (no login needed)" value={ghostName} onChange={(e) => setGhostName(e.target.value)} />
              <button className="btn !px-4">Add</button>
            </form>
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
      </motion.main>

      <ExpenseSheet expense={expenses.find((x) => x.id === openId) ?? null} names={names} cur={cur} me={me} isAdmin={!!isAdmin} onClose={() => setOpenId(null)} onChanged={load} />

      <motion.nav initial={{ y: 120 }} animate={{ y: 0 }} transition={{ ...spring, delay: 0.2 }} className="no-print fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md items-center justify-around rounded-[1.75rem] bg-white/90 px-2 py-2 shadow-[0_10px_40px_rgba(15,23,42,.18)] ring-1 ring-slate-900/5 backdrop-blur-xl">
          {tabs.slice(0, 2).map((t) => <DockBtn key={t.key} t={t} active={tab === t.key} onClick={() => setTab(t.key)} />)}
          <motion.div className="-mt-9" whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.08, rotate: 90 }} transition={spring}>
            <Link to={`/g/${id}/add`} aria-label="Add expense" className="pulse-ring relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-xl shadow-emerald-500/40 ring-4 ring-[var(--app-bg)]">{Icon.plus}</Link>
          </motion.div>
          {tabs.slice(2).map((t) => <DockBtn key={t.key} t={t} active={tab === t.key} onClick={() => setTab(t.key)} />)}
        </div>
      </motion.nav>
    </div>
  )
}

function DockBtn({ t, active, onClick }: { t: { label: string; icon: ReactElement }; active: boolean; onClick: () => void }) {
  return (
    <motion.button whileTap={{ scale: 0.88 }} onClick={onClick} className={`relative flex w-16 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${active ? 'text-emerald-600' : 'text-slate-400'}`}>
      {active && <motion.span layoutId="dockpill" transition={spring} className="absolute inset-0 rounded-2xl bg-emerald-50" />}
      <motion.span className="relative" animate={{ y: active ? -2 : 0, scale: active ? 1.12 : 1 }} transition={spring}>{t.icon}</motion.span>
      <span className="relative">{t.label}</span>
    </motion.button>
  )
}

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

function Insights({ expenses, names, cur, group, isAdmin, reload }: { expenses: Expense[]; names: Record<string, string>; cur: string; group: Group; isAdmin: boolean; reload: () => void }) {
  const now = new Date()
  const monthKey = now.toISOString().slice(0, 7)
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
    return Object.entries(m).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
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
  if (!expenses.length) return <div className="card py-12 text-center"><div className="text-4xl">📊</div><p className="mt-2 font-semibold">Nothing to show yet</p><p className="text-sm text-slate-500">Add expenses to see insights.</p></div>
  return (
    <>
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
            <select className="input !w-24 !py-2" value={group.currency} onChange={(e) => setCurrency(e.target.value)}>{CURS.map((c) => <option key={c}>{c}</option>)}</select>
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
          <BarChart data={byMonth}><XAxis dataKey="month" fontSize={11} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => fmt(Number(v), cur)} cursor={{ fill: 'rgba(16,185,129,.08)' }} /><Bar dataKey="total" fill="#10b981" radius={[8, 8, 0, 0]} /></BarChart>
        </ResponsiveContainer>
      </div>
      <div className="card rise">
        <p className="mb-2 font-bold">Who paid</p>
        {byPayer.map(([u, v]) => <div key={u} className="flex items-center gap-3 py-1.5"><Avatar name={names[u] ?? '?'} size={32} /><span className="flex-1">{names[u]}</span><b>{fmt(v, cur)}</b></div>)}
      </div>
    </>
  )
}
