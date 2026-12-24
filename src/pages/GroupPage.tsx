import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmt, netBalances, simplify, upiLink } from '../lib/money'
import { describe } from '../lib/activity'
import ExpenseSheet from '../components/ExpenseSheet'
import PullToRefresh from '../components/PullToRefresh'
import Recap from '../components/Recap'
import Deleted from '../components/Deleted'
import FilterBar, { matches, NO_FILTER, type Filter } from '../components/FilterBar'
import DefaultSplit from '../components/DefaultSplit'
import { shareStatement } from '../lib/statement'
import { localDate } from '../lib/date'
import { settleMoment } from '../components/SettleMoment'
import { animate, motion, useDragControls, useMotionValue, useMotionValueEvent, useScroll, useTransform } from 'motion/react'
import { AnimatedNumber, Avatar, CatIcon, Ico, LoadError, NavBar, Skeleton, ThemeToggle, burst, haptic, spring, toast } from '../components/ui'
import type { Activity, Expense, Group, Member, Settlement } from '../lib/types'

type Tab = 'expenses' | 'balances' | 'insights' | 'members'
const TAB_ORDER: Tab[] = ['expenses', 'balances', 'insights', 'members']
const COLORS = ['#0071e3', '#34c759', '#ff9f0a', '#af52de', '#ff375f', '#5ac8fa', '#ffd60a', '#8e8e93', '#30b0c7', '#a2845e']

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
  const [view, setView] = useState<'list' | 'activity' | 'deleted'>('list')
  const [activity, setActivity] = useState<Activity[]>([])
  const [ghostName, setGhostName] = useState('')
  const [paying, setPaying] = useState<{ key: string; amount: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  const [loadErr, setLoadErr] = useState('')
  const { scrollY } = useScroll()
  const heroY = useTransform(scrollY, [0, 240], [0, -34])
  const heroO = useTransform(scrollY, [0, 230], [1, 0.2])
  const heroS = useTransform(scrollY, [0, 240], [1, 0.93])
  const [hideDock, setHideDock] = useState(false)
  useMotionValueEvent(scrollY, 'change', (y) => {
    const p = scrollY.getPrevious() ?? 0
    if (y > p + 6 && y > 140) setHideDock(true)
    else if (y < p - 6) setHideDock(false)
  })
  const [tabDir, setTabDir] = useState(0)
  const swipe = useDragControls()
  const goTab = (t: Tab) => { setTabDir(Math.sign(TAB_ORDER.indexOf(t) - TAB_ORDER.indexOf(tab))); setTab(t); haptic(6) }

  const load = useCallback(async () => {
    const [g, m, e, s, ac] = await Promise.all([
      supabase.from('groups').select('*').eq('id', id).single(),
      supabase.from('group_members').select('*, profiles(id,name,upi_id,is_ghost)').eq('group_id', id),
      supabase.from('splitit_expenses').select('*, expense_splits(*)').eq('group_id', id).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').eq('group_id', id).order('created_at', { ascending: false }),
      supabase.from('activity').select('*').eq('group_id', id).order('created_at', { ascending: false }).limit(60),
    ])
    // PGRST116 = no such group (or no access). Anything else must not look like an empty, settled group.
    if (g.error?.code === 'PGRST116') return nav('/', { replace: true })
    const failed = g.error ?? m.error ?? e.error ?? s.error
    if (failed) return setLoadErr(failed.message)
    setLoadErr('')
    setGroup(g.data); setMembers((m.data ?? []) as Member[]); setExpenses((e.data ?? []) as Expense[]); setSettlements(s.data ?? []); setActivity((ac.data ?? []) as Activity[])
  }, [id, nav])

  useEffect(() => {
    localStorage.setItem('lastGroup', id!)
    supabase.rpc('run_recurring', { gid: id }).then(() => load())
    const ch = supabase.channel(`group-${id}`)
    for (const table of ['splitit_expenses', 'expense_splits', 'settlements', 'group_members', 'activity'])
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
    setSaving(true)
    const { data, error } = await supabase.from('settlements').insert({ group_id: id, from_user: from, to_user: to, amount, settled_on: localDate() }).select('*').single()
    setSaving(false)
    if (error) return toast(error.message)
    if (data?.confirmed === false) { setPaying(null); toast(`Waiting for ${nameOf(to)} to confirm`); return load() }
    const who = (u: string) => members.find((m) => m.user_id === u)?.profiles.name ?? names[u]
    setPaying(null); settleMoment({ from: who(from), to: who(to), amount, cur }); load()
  }

  const undoPayment = async (s: Settlement) => {
    if (!confirm(`Remove the payment of ${fmt(s.amount, cur)} from ${names[s.from_user]} to ${names[s.to_user]}?`)) return
    // Row-level security silently skips rows you may not delete, so ask for the deleted row back.
    const { data, error } = await supabase.from('settlements').delete().eq('id', s.id).select('id')
    if (error || !data?.length) return toast(error?.message ?? 'Only the person who recorded it or an admin can remove it')
    toast('Payment removed'); load()
  }

  const confirmPayment = async (s: Settlement) => {
    const { error } = await supabase.rpc('confirm_payment', { sid: s.id })
    if (error) return toast(error.message)
    settleMoment({ from: nameOf(s.from_user), to: nameOf(s.to_user), amount: s.amount, cur }); load()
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

  // Someone who still owes, is owed, or has a payment waiting cannot leave the list.
  const removeMember = async (uid: string) => {
    const who = uid === me ? 'You' : nameOf(uid)
    if (Math.abs(net[uid] ?? 0) > 0.005) return toast(`${who} can't be removed until the balance is settled`)
    if (settlements.some((s) => s.confirmed === false && (s.from_user === uid || s.to_user === uid))) return toast('A payment is still waiting for confirmation')
    if (!confirm(uid === me ? 'Leave this group?' : `Remove ${who}?`)) return
    const { data, error } = await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', uid).select('user_id')
    if (error || !data?.length) return toast(error?.message ?? 'Could not remove')
    if (uid === me) nav('/'); else load()
  }

  const archived = Boolean(members.find((m) => m.user_id === me)?.archived)
  const toggleArchive = async () => {
    const { error } = await supabase.rpc('set_archived', { gid: id, hide: !archived })
    if (error) return toast(error.message)
    toast(archived ? 'Back on your home screen' : 'Archived'); load()
  }

  const delExpense = async (eid: string) => {
    if (!confirm('Delete this expense?')) return
    const { data, error } = await supabase.from('splitit_expenses').delete().eq('id', eid).select('id')
    if (error || !data?.length) toast(error ? `Not deleted: ${error.message}` : 'Not deleted: only the creator or an admin can delete this')
    load()
  }

  const viewReceipt = async (path: string) => {
    const { data } = await supabase.storage.from('receipts').createSignedUrl(path, 300)
    if (data) window.open(data.signedUrl, '_blank')
  }

  if (loadErr) return <LoadError message={loadErr} retry={load} />
  if (!group) return (
    <div className="mx-auto max-w-lg space-y-4 p-3">
      <Skeleton className="h-52 !rounded-[2rem]" /><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" />
    </div>
  )
  const myNet = net[me] ?? 0
  const status = myNet > 0.005 ? `You are owed ${fmt(myNet, cur)}` : myNet < -0.005 ? `You owe ${fmt(-myNet, cur)}` : 'You are all settled up'
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  const shown = expenses.filter((e) => matches(e, filter))
  const filtering = Object.values(filter).some(Boolean)
  const grouped = shown.reduce<Record<string, Expense[]>>((acc, e) => { (acc[e.expense_date] ??= []).push(e); return acc }, {})
  const dateLabel = (d: string) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  const tabs: { key: Tab; label: string; icon: ReactElement }[] = [
    { key: 'expenses', label: 'Expenses', icon: <Ico n="list" /> },
    { key: 'balances', label: 'Balances', icon: <Ico n="scale" /> },
    { key: 'insights', label: 'Insights', icon: <Ico n="chart" /> },
    { key: 'members', label: 'People', icon: <Ico n="users" /> },
  ]

  return (
    <div className="mx-auto max-w-lg pb-32">
      <PullToRefresh onRefresh={load} />
      <NavBar title={group.name}
        left={<Link to="/" className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-white ring-1 ring-[var(--border)]" aria-label="Back"><Ico n="back" /></Link>}
        right={<ThemeToggle className="!h-9 !w-9 !text-base" />} />
      <div className="p-4 pb-0 pt-16">
        <motion.section style={{ y: heroY, opacity: heroO, scale: heroS, transformOrigin: 'left top' }} className="px-1">
          <div className="flex items-end justify-between gap-3">
            <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="text-[34px] font-bold leading-tight tracking-[-0.02em]">{group.name}</motion.h1>
            <div className="mb-1 flex shrink-0 -space-x-2">
              {members.slice(0, 4).map((m, i) => (
                <motion.span key={m.user_id} initial={{ scale: 0, x: -10 }} animate={{ scale: 1, x: 0 }} transition={{ ...spring, delay: 0.25 + i * 0.07 }}><Avatar name={m.profiles.name} size={32} ring /></motion.span>
              ))}
              {members.length > 4 && <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 ring-2 ring-[var(--app-bg)]">+{members.length - 4}</span>}
            </div>
          </div>
          <p className="mt-4 text-[15px] text-slate-500">{myNet > 0.005 ? 'You are owed' : myNet < -0.005 ? 'You owe' : 'Balance'}</p>
          <motion.p initial={{ opacity: 0, y: 22, filter: 'blur(10px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ type: 'spring', stiffness: 160, damping: 20, delay: 0.1 }}
            className="text-[48px] font-bold leading-[1.1] tracking-[-0.025em]">
            {myNet > 0.005 || myNet < -0.005 ? <AnimatedNumber value={Math.abs(myNet)} format={(n) => fmt(n, cur)} /> : 'Settled up'}
          </motion.p>
          <p className="mt-1 text-sm text-slate-500 print:hidden">{members.length} people · {fmt(total, cur)} spent in total</p>
          <p className="hidden print:block">{status}</p>
          <div className="no-print mt-4 flex flex-wrap gap-2">
            {[<button key="s" className="btn !px-4 !py-2 !text-[15px]" onClick={share}><Ico n="share" size={16} /> Share</button>,
              <button key="c" className="btn-ghost !px-4 !py-2 !text-[15px]" onClick={exportCsv}>CSV</button>,
              <button key="p" className="btn-ghost !px-4 !py-2 !text-[15px]" onClick={() => window.print()}>PDF</button>].map((b, i) => (
              <motion.span key={i} initial={{ opacity: 0, y: 12, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring, delay: 0.3 + i * 0.07 }}>{b}</motion.span>
            ))}
          </div>
        </motion.section>
      </div>

      <motion.main key={tab} initial={{ opacity: 0, x: tabDir * 56 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 32 }}
        drag="x" dragListener={false} dragControls={swipe} dragDirectionLock dragSnapToOrigin dragElastic={0.2}
        onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('[data-noswipe],input,textarea,select,button,a,svg')) swipe.start(e) }}
        onDragEnd={(_, i) => { const k = TAB_ORDER.indexOf(tab); if (i.offset.x < -90 && k < 3) goTab(TAB_ORDER[k + 1]); else if (i.offset.x > 90 && k > 0) goTab(TAB_ORDER[k - 1]) }}
        style={{ touchAction: 'pan-y' }} className="space-y-3 px-4 pt-5">
        {tab === 'expenses' && (
          <>
            <div className="no-print flex gap-1 rounded-2xl bg-slate-100 p-1 text-sm">
              {(['list', 'activity', 'deleted'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={`relative flex-1 rounded-xl py-1.5 font-semibold ${view === v ? 'accent' : 'text-slate-500'}`}>
                  {view === v && <motion.span layoutId="viewpill" transition={spring} className="pill-on absolute inset-0 rounded-xl" />}
                  <span className="relative">{v === 'list' ? 'Expenses' : v === 'activity' ? 'Activity' : 'Deleted'}</span>
                </button>
              ))}
            </div>
            {view === 'deleted' ? <Deleted groupId={id!} cur={cur} onRestored={load} /> : view === 'activity' ? (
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
            {expenses.length > 0 && <FilterBar value={filter} set={setFilter} expenses={expenses} names={names} />}
            {filtering && <p className="px-1 text-xs text-slate-500">{shown.length} of {expenses.length} expenses · {fmt(shown.reduce((s, e) => s + e.amount, 0), cur)}</p>}
            {Object.entries(grouped).map(([d, list]) => (
              <div key={d} className="rise">
                <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">{dateLabel(d)}</p>
                <div className="card divide-y divide-slate-100 !p-1">
                  {list.map((e, ei) => {
                    const mine = e.expense_splits.find((s) => s.user_id === me)?.amount ?? 0
                    const delta = (e.paid_by === me ? e.amount : 0) - mine
                    return (
                      <SwipeRow key={e.id} delay={Math.min(ei, 8) * 0.05} onOpen={() => setOpenId(e.id)} canEdit={e.created_by === me || !!isAdmin} editTo={`/g/${id}/edit/${e.id}`} onDelete={() => delExpense(e.id)}>
                        <div className="flex items-center gap-3">
                          <CatIcon category={e.category} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">
                              {e.description}
                              {e.recurring && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-600">{e.recurring}</span>}
                            </div>
                            <div className="truncate text-xs text-slate-500">{names[e.paid_by]} {e.amount < 0 ? 'received' : 'paid'} {fmt(Math.abs(e.amount), cur)}</div>
                          </div>
                          <div className="text-right">
                            {e.paid_by !== me && !mine ? <div className="text-xs text-slate-400">not involved</div> : delta >= 0 ? (
                              <><div className="text-[11px] font-medium text-emerald-600">{e.amount < 0 ? 'you get' : 'you lent'}</div><div className="font-bold text-emerald-600">{fmt(delta, cur)}</div></>
                            ) : (
                              <><div className="text-[11px] font-medium text-rose-500">you owe</div><div className="font-bold text-rose-500">{fmt(-delta, cur)}</div></>
                            )}
                          </div>
                        </div>
                        {e.notes && <p className="mt-1 truncate pl-14 text-xs text-slate-500">{e.notes}</p>}
                      </SwipeRow>
                    )
                  })}
                </div>
              </div>
            ))}
            {!filtering && settlements.length > 0 && <p className="px-1 pt-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Payments</p>}
            {!filtering && settlements.map((s) => (
              <div key={s.id} className="card flex items-center gap-3 !py-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-xl">💸</span>
                <div className="flex-1 text-sm"><b>{names[s.from_user]}</b> paid <b>{names[s.to_user]}</b><div className="text-xs text-slate-500">{dateLabel(s.settled_on)}{s.confirmed === false && ' · waiting for confirmation'}</div>
                  {s.confirmed === false && s.to_user === me && <button className="no-print btn mt-1 !px-4 !py-1 text-xs" onClick={() => confirmPayment(s)}>I got it</button>}
                </div>
                <div className="text-right">
                  <b className="text-emerald-600">{fmt(s.amount, cur)}</b>
                  {(s.created_by === me || s.to_user === me || isAdmin) && <button className="no-print block w-full text-right text-xs font-medium text-rose-500" onClick={() => undoPayment(s)}>{s.confirmed === false && s.to_user === me ? 'Reject' : 'Undo'}</button>}
                </div>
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
            {settlements.some((s) => s.confirmed === false) && <p className="px-1 text-xs text-slate-500">Payments waiting for confirmation are not counted yet. Don't record them again.</p>}
            {plan.map((p, i) => (
              <div key={i} className="card rise flex flex-wrap items-center gap-3">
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
                  <button className="btn !px-4 !py-1.5 text-sm" onClick={() => setPaying(paying?.key === p.from + p.to ? null : { key: p.from + p.to, amount: p.amount.toFixed(2) })}>Settle</button>
                </div>
                {paying?.key === p.from + p.to && (
                  <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); const v = Math.round(parseFloat(paying.amount) * 100) / 100; if (v > 0) settle(p.from, p.to, v) }}>
                    <label className="block text-xs text-slate-500">How much did {names[p.from] === 'You' ? 'you' : names[p.from]} pay {names[p.to] === 'You' ? 'you' : names[p.to]}?
                      <input className="input mt-1" type="number" step="0.01" min="0.01" inputMode="decimal" required value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} />
                    </label>
                    {parseFloat(paying.amount) < p.amount && <p className="text-xs text-slate-500">{fmt(p.amount - (parseFloat(paying.amount) || 0), cur)} will still be left.</p>}
                    {parseFloat(paying.amount) > p.amount && <p className="text-xs text-rose-500">That is {fmt(parseFloat(paying.amount) - p.amount, cur)} more than is owed.</p>}
                    <button className="btn w-full" disabled={saving}>{saving ? 'Saving…' : 'Record payment'}</button>
                  </form>
                )}
              </div>
            ))}
            {!plan.length && <div className="card py-10 text-center"><div className="text-4xl">🎉</div><p className="mt-2 font-semibold">Everyone is settled up</p></div>}
          </>
        )}

        {tab === 'insights' && expenses.length > 0 && <button className="btn-ghost w-full" onClick={() => shareStatement({ group: group.name, cur, expenses, settlements, names: Object.fromEntries(members.map((m) => [m.user_id, m.profiles.name])), plan })}>Share monthly statement</button>}

        {tab === 'insights' && <Insights expenses={expenses} names={names} cur={cur} group={group} isAdmin={!!isAdmin} reload={load} />}

        {tab === 'members' && (
          <>
            <div className="rise rounded-lg bg-[#1d1d1f] p-5 text-white">
              <p className="text-sm font-semibold">Invite friends</p>
              <p className="mb-3 text-xs text-white/60">Anyone with this link can open it in a browser and join. No install needed.</p>
              <input className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white/90 outline-none ring-1 ring-white/10" readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="mt-3 flex gap-2">
                <button className="btn !py-2 text-sm" onClick={share}><Ico n="share" size={16} /> Share link</button>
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
                    <button className="text-sm font-medium text-rose-500" onClick={() => removeMember(m.user_id)}>Remove</button>
                  )}
                </div>
              ))}
            </div>
            {isAdmin && members.length > 1 && <DefaultSplit group={group} members={members} names={names} reload={load} />}
            <button className="btn-ghost w-full" onClick={toggleArchive}>{archived ? 'Unarchive group' : 'Archive group (hide from my home)'}</button>
            <form onSubmit={addGhost} className="card flex gap-2 !p-2">
              <input className="input !bg-transparent !ring-0" placeholder="Add a friend by name (no login needed)" value={ghostName} onChange={(e) => setGhostName(e.target.value)} />
              <button className="btn !px-4">Add</button>
            </form>
            {isAdmin ? (
              <button className="btn-ghost w-full !text-rose-600 !shadow-[inset_0_0_0_1px_var(--error)]" onClick={async () => {
                if (confirm('Delete this group and all its expenses forever?')) { await supabase.from('groups').delete().eq('id', id); nav('/') }
              }}>Delete group</button>
            ) : (
              <button className="btn-ghost w-full" onClick={() => removeMember(me)}>Leave group</button>
            )}
          </>
        )}
      </motion.main>

      <ExpenseSheet expense={expenses.find((x) => x.id === openId) ?? null} names={names} cur={cur} me={me} isAdmin={!!isAdmin} onClose={() => setOpenId(null)} onChanged={load} />

      <motion.nav initial={{ y: 120 }} animate={{ y: hideDock ? 150 : 0 }} transition={{ ...spring, delay: hideDock ? 0 : 0.05 }} className="no-print fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="dock mx-auto flex max-w-md items-center justify-around px-2 py-2 backdrop-blur-xl">
          {tabs.slice(0, 2).map((t) => <DockBtn key={t.key} t={t} active={tab === t.key} onClick={() => goTab(t.key)} />)}
          <motion.div className="-mt-8" whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.08, rotate: 90 }} transition={spring}>
            <Link to={`/g/${id}/add`} aria-label="Add expense" className="relative flex h-14 w-14 items-center justify-center rounded-full [background:var(--primary)] text-[var(--on-primary)] shadow-[var(--btn-shadow)] ring-4 ring-[var(--app-bg)]"><Ico n="plus" size={26} strokeWidth={2.6} /></Link>
          </motion.div>
          {tabs.slice(2).map((t) => <DockBtn key={t.key} t={t} active={tab === t.key} onClick={() => goTab(t.key)} />)}
        </div>
      </motion.nav>
    </div>
  )
}

function DockBtn({ t, active, onClick }: { t: { label: string; icon: ReactElement }; active: boolean; onClick: () => void }) {
  return (
    <motion.button whileTap={{ scale: 0.88 }} onClick={onClick} className={`relative flex w-16 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${active ? 'accent' : 'text-slate-400'}`}>
      {active && <motion.span layoutId="dockpill" transition={spring} className="absolute inset-0 rounded-2xl bg-[rgb(var(--accent-rgb)/0.10)]" />}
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


/** iOS-style swipe-left row: reveals Edit / Delete, snaps open or closed, tap opens details. */
function SwipeRow({ children, onOpen, canEdit, editTo, onDelete, delay }: { children: React.ReactNode; onOpen: () => void; canEdit: boolean; editTo: string; onDelete: () => void; delay: number }) {
  const x = useMotionValue(0)
  const hint = useTransform(x, [-144, -40, 0], [1, 0.5, 0])
  const settle = (to: number) => animate(x, to, { type: 'spring', stiffness: 520, damping: 40 })
  return (
    <div data-noswipe className="rise relative overflow-hidden rounded-2xl" style={{ animationDelay: `${delay}s` }}>
      {canEdit && (
        <motion.div style={{ opacity: hint }} className="absolute inset-y-0 right-0 flex">
          <Link to={editTo} className="flex w-[72px] items-center justify-center [background:var(--primary)] text-[15px] font-semibold text-[var(--on-primary)]">Edit</Link>
          <button onClick={() => { settle(0); onDelete() }} className="flex w-[72px] items-center justify-center bg-[var(--error)] text-[15px] font-semibold text-white">Delete</button>
        </motion.div>
      )}
      <motion.div style={{ x }} drag={canEdit ? 'x' : false} dragDirectionLock dragConstraints={{ left: -144, right: 0 }} dragElastic={0.08}
        onDragEnd={(_, i) => { haptic(5); settle(i.offset.x < -50 || i.velocity.x < -400 ? -144 : 0) }}
        onTap={() => (x.get() < -10 ? settle(0) : onOpen())} whileTap={{ backgroundColor: 'rgba(120,120,128,.08)' }}
        className="relative cursor-pointer bg-white p-3" >
        {children}
      </motion.div>
    </div>
  )
}
