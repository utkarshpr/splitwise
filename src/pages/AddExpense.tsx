import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { convert, distribute, fmt } from '../lib/money'
import { saveExpense, writeExpense } from '../lib/queue'
import { localDate } from '../lib/date'
import { parseQuick, parseReceiptItems } from '../lib/nl'
import { CATEGORIES, type Expense, type Item, type Member } from '../lib/types'
import { AnimatedNumber, Avatar, CAT, Ico, burst, spring, toast } from '../components/ui'

type Mode = 'equal' | 'exact' | 'percent' | 'shares' | 'items'
type DraftItem = { name: string; price: string; who: string[] }
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB']
const MODE_LABEL: Record<Mode, string> = { equal: 'Equal', exact: 'Exact', percent: '%', shares: 'Shares', items: 'Items' }

function parseTotal(text: string) {
  const nums = (s: string) => [...s.matchAll(/\d[\d,]*\.\d{2}/g)].map((m) => parseFloat(m[0].replace(/,/g, '')))
  const t = text.split('\n').filter((l) => /total|amount due|grand/i.test(l)).flatMap(nums)
  const all = nums(text)
  return t.length ? Math.max(...t) : all.length ? Math.max(...all) : 0
}

export default function AddExpense() {
  const { id, eid } = useParams()
  const editing = !!eid
  const nav = useNavigate()
  const { session } = useAuth()
  const me = session!.user.id
  const [members, setMembers] = useState<Member[]>([])
  const [gcur, setGcur] = useState('INR')
  const [desc, setDesc] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [category, setCategory] = useState('general')
  const [date, setDate] = useState(localDate())
  const [paidBy, setPaidBy] = useState(me)
  const [mode, setMode] = useState<Mode>('equal')
  const [sel, setSel] = useState<Record<string, boolean>>({})
  const [vals, setVals] = useState<Record<string, string>>({})
  const [items, setItems] = useState<DraftItem[]>([])
  const [extra, setExtra] = useState('')
  const [notes, setNotes] = useState('')
  const [recurring, setRecurring] = useState<'' | 'weekly' | 'monthly'>('')
  const [file, setFile] = useState<File | null>(null)
  const [received, setReceived] = useState(false) // money coming in: saved as a negative expense
  const [payers, setPayers] = useState<Record<string, string>>({})
  const [wasRecurring, setWasRecurring] = useState<'' | 'weekly' | 'monthly'>('')
  const partIds = useRef<Record<string, string>>({}) // same ids on retry, so parts are not added twice
  const [quick, setQuick] = useState('')
  const [ocrBusy, setOcrBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    ;(async () => {
      const [g, m] = await Promise.all([
        supabase.from('groups').select('*').eq('id', id).single(),
        supabase.from('group_members').select('*, profiles(id,name)').eq('group_id', id),
      ])
      const ms = (m.data ?? []) as Member[]
      const gc = g.data?.currency ?? 'INR'
      setMembers(ms); setGcur(gc); setCurrency(gc)
      const all = Object.fromEntries(ms.map((x) => [x.user_id, true]))

      if (editing) {
        const { data } = await supabase.from('splitit_expenses').select('*, expense_splits(*)').eq('id', eid).single()
        const e = data as Expense | null
        if (!e) return nav(`/g/${id}`, { replace: true })
        setDesc(e.description); setAmount(String(Math.abs(e.amount))); setCategory(e.category); setDate(e.expense_date)
        setReceived(e.amount < 0); setRecurring(e.recurring ?? ''); setWasRecurring(e.recurring ?? '')
        setPaidBy(e.paid_by); setNotes(e.notes ?? '')
        const chosen = Object.fromEntries(ms.map((x) => [x.user_id, e.expense_splits.some((s) => s.user_id === x.user_id)]))
        setSel(chosen)
        if (e.items?.length) {
          setMode('items')
          setItems(e.items.map((i) => ({ name: i.name, price: String(i.price), who: i.who })))
          setExtra(String(Math.max(0, +(e.amount - e.items.reduce((s, i) => s + i.price, 0)).toFixed(2)) || ''))
        } else {
          const amts = e.expense_splits.map((s) => Math.abs(s.amount))
          const equalish = Math.max(...amts) - Math.min(...amts) <= 0.011
          if (equalish) setMode('equal')
          else { setMode('exact'); setVals(Object.fromEntries(e.expense_splits.map((s) => [s.user_id, String(Math.abs(s.amount))]))) }
        }
      } else {
        // The group's default split wins over the remembered one.
        const fixed = Object.entries((g.data?.default_split ?? {}) as Record<string, number>).filter(([u]) => ms.some((x) => x.user_id === u))
        // Ignored once someone in it has left, since it would no longer add up.
        if (Math.abs(fixed.reduce((s, [, v]) => s + v, 0) - 100) < 0.01) {
          setMode('percent')
          setSel(Object.fromEntries(ms.map((x) => [x.user_id, fixed.some(([u]) => u === x.user_id)])))
          setVals(Object.fromEntries(fixed.map(([u, v]) => [u, String(v)])))
          return
        }
        // smart defaults: reuse how this group usually splits
        try {
          const d = JSON.parse(localStorage.getItem(`defaults:${id}`) ?? 'null') as { mode: Mode; sel: string[] } | null
          if (d) {
            setMode(d.mode === 'items' ? 'equal' : d.mode)
            setSel(Object.fromEntries(ms.map((x) => [x.user_id, d.sel.includes(x.user_id)])))
            if (!d.sel.length) setSel(all)
            return
          }
        } catch { /* ignore */ }
        setSel(all)
      }
    })()
  }, [id, eid, editing, nav])

  const nameOf = (m: Member) => (m.user_id === me ? 'You' : m.profiles.name)
  const chosen = members.filter((m) => sel[m.user_id])
  const itemsSum = items.reduce((s, i) => s + (parseFloat(i.price) || 0), 0)
  const extraN = parseFloat(extra) || 0
  const total = mode === 'items' ? +(itemsSum + extraN).toFixed(2) : parseFloat(amount) || 0

  /** Per-person amounts in the entry currency. */
  const preview = useMemo(() => {
    const out: Record<string, number> = {}
    if (mode === 'items') {
      const sub: Record<string, number> = {}
      for (const it of items) {
        const p = parseFloat(it.price) || 0
        const who = it.who.filter((u) => sel[u])
        if (!who.length) continue
        const part = distribute(p, Object.fromEntries(who.map((u) => [u, 1])))
        for (const u of who) sub[u] = (sub[u] ?? 0) + part[u]
      }
      const ex = extraN > 0 && itemsSum > 0 ? distribute(extraN, sub) : {}
      for (const u of Object.keys(sub)) out[u] = +(sub[u] + (ex[u] ?? 0)).toFixed(2)
      return out
    }
    const w: Record<string, number> = {}
    for (const m of chosen) {
      const v = parseFloat(vals[m.user_id] ?? '')
      w[m.user_id] = mode === 'equal' ? 1 : isNaN(v) ? (mode === 'shares' ? 1 : 0) : v
    }
    return mode === 'exact' ? w : distribute(total, w)
  }, [chosen, vals, mode, total, items, sel, extraN, itemsSum])

  const applyQuick = () => {
    const q = parseQuick(quick, members.map((m) => ({ id: m.user_id, name: m.profiles.name })), me)
    if (!q) return toast('Try: “dinner 1200 with Rahul and Priya, I paid”')
    setDesc(q.description); setAmount(String(q.amount)); setCategory(q.category); setMode('equal')
    setSel(Object.fromEntries(members.map((m) => [m.user_id, q.participants.includes(m.user_id)])))
    if (q.paidBy) setPaidBy(q.paidBy)
    setQuick(''); toast('Filled in ✨')
  }

  const scan = async (f: File) => {
    setFile(f); setOcrBusy(true)
    try {
      const { recognize } = await import('tesseract.js')
      const { data } = await recognize(f, 'eng')
      const found = parseReceiptItems(data.text)
      if (mode === 'items' && found.length) {
        const who = chosen.map((m) => m.user_id)
        setItems(found.map((i) => ({ name: i.name, price: String(i.price), who })))
        toast(`Found ${found.length} items`)
      } else {
        const t = parseTotal(data.text)
        if (t && !amount) setAmount(String(t))
        if (!desc) setDesc('Receipt')
      }
    } catch { /* OCR is best-effort */ }
    setOcrBusy(false)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (paidBy === '*' && editing) return setErr('Pick who paid')
    if (!chosen.length) return setErr('Pick at least one person to split with')
    if (total <= 0) return setErr('Enter an amount')
    const sum = Object.values(preview).reduce((s, v) => s + v, 0)
    if (mode === 'exact' && Math.abs(sum - total) > 0.01) return setErr(`Amounts add up to ${sum.toFixed(2)}, need ${total.toFixed(2)}`)
    if (mode === 'percent' && Math.abs(chosen.reduce((s, m) => s + (parseFloat(vals[m.user_id]) || 0), 0) - 100) > 0.01) return setErr('Percentages must add up to 100')
    if (mode === 'items') {
      if (!items.length) return setErr('Add at least one item')
      if (items.some((i) => !(parseFloat(i.price) > 0) || !i.who.some((u) => sel[u]))) return setErr('Every item needs a price and at least one person')
    }

    const multi = paidBy === '*'
    const paid = Object.fromEntries(members.map((m) => [m.user_id, parseFloat(payers[m.user_id]) || 0]).filter(([, v]) => (v as number) > 0)) as Record<string, number>
    if (multi && Math.abs(Object.values(paid).reduce((s, v) => s + v, 0) - total) > 0.01) return setErr(`What each person paid must add up to ${total.toFixed(2)}`)

    setBusy(true)
    try {
      let finalTotal = total
      let fx: { rate: number } | null = null
      if (currency !== gcur) {
        const c = await convert(total, currency, gcur)
        finalTotal = c.value; fx = { rate: c.rate }
      }
      const weights = Object.fromEntries(Object.entries(preview).filter(([, v]) => v > 0))
      const sign = received ? -1 : 1
      const share = (amount: number) => Object.entries(distribute(amount, weights)).map(([user_id, v]) => ({ user_id, amount: sign * v }))
      const itemsJson: Item[] | null = mode === 'items' && !multi ? items.map((i) => ({ name: i.name, price: parseFloat(i.price), who: i.who.filter((u) => sel[u]) })) : null
      const original = fx ? { original_amount: sign * total, original_currency: currency, fx_rate: fx.rate } : {}
      const upload = async () => {
        if (!file || !navigator.onLine) return null
        const path = `${id}/${crypto.randomUUID()}.${file.name.split('.').pop() || 'jpg'}`
        const up = await supabase.storage.from('receipts').upload(path, file)
        return up.error ? null : path
      }
      const nextAfter = (from: string, every: string) => new Date(new Date(from).getTime() + (every === 'weekly' ? 7 : 30) * 864e5).toISOString().slice(0, 10)

      if (editing) {
        await writeExpense(eid!, {
          description: desc.trim(), amount: sign * finalTotal, paid_by: paidBy, category, expense_date: date, notes: notes || null,
          items: itemsJson, updated_at: new Date().toISOString(), updated_by: me, ...original,
        }, share(finalTotal))
        const extra: Record<string, unknown> = {}
        // Counted from today at the earliest, so switching repeat on does not create a backlog.
        if (recurring !== wasRecurring) Object.assign(extra, { recurring: recurring || null, next_due: recurring ? nextAfter(date > localDate() ? date : localDate(), recurring) : null })
        const receipt = await upload()
        if (receipt) extra.receipt_path = receipt
        if (Object.keys(extra).length) {
          const { error } = await supabase.from('splitit_expenses').update(extra).eq('id', eid)
          if (error) throw error
        }
        toast('Expense updated ✏️')
        nav(`/g/${id}`, { replace: true })
        return
      }

      const receipt_path = await upload()
      const next = recurring ? nextAfter(date, recurring) : null
      // One saved expense per payer, each split the same way.
      const parts = Object.entries(multi ? distribute(finalTotal, paid) : { [paidBy]: finalTotal })
      let queued = false
      for (const [n, [payer, amount]] of parts.entries()) {
        queued = await saveExpense({
          id: (partIds.current[payer] ??= crypto.randomUUID()),
          group_id: id!, description: multi ? `${desc.trim()} (${n + 1}/${parts.length})` : desc.trim(), amount: sign * amount, paid_by: payer, category, expense_date: date,
          notes: notes || null, receipt_path: n ? null : receipt_path, recurring: recurring || null, next_due: next, splits: share(amount),
          items: itemsJson, ...(multi ? {} : original),
        })
      }
      localStorage.setItem(`defaults:${id}`, JSON.stringify({ mode, sel: chosen.map((m) => m.user_id) }))
      if (queued) toast('Offline — saved on this device, will sync later')
      else { burst('Saved'); await new Promise((r) => setTimeout(r, 750)) }
      nav(`/g/${id}`, { replace: true })
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String((ex as { message?: string })?.message ?? ex))
      setBusy(false)
    }
  }

  const unit = mode === 'percent' ? '%' : mode === 'shares' ? 'sh' : currency === 'INR' ? '₹' : currency
  const setItem = (i: number, patch: Partial<DraftItem>) => setItems(items.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const currencies = CURRENCIES.includes(gcur) ? CURRENCIES : [gcur, ...CURRENCIES]

  return (
    <div className="mx-auto max-w-lg pb-32">
      <div className="flex items-center gap-3 p-4">
        <Link to={`/g/${id}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-900/5" aria-label="Back"><Ico n="back" /></Link>
        <h1 className="text-xl font-extrabold tracking-tight">{editing ? 'Edit expense' : 'New expense'}</h1>
      </div>
      <form onSubmit={submit} className="space-y-4 px-4">
        {!editing && (
          <div className="rise flex gap-2 rounded-2xl bg-white p-2 ring-1 ring-[var(--border)]">
            <span className="pl-2 pt-2.5 text-[var(--accent)]">✦</span>
            <input className="flex-1 bg-transparent px-1 py-2 text-sm outline-none placeholder:text-slate-400" placeholder="Quick add: dinner 1200 with Rahul and Priya, I paid"
              value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyQuick() } }} />
            <button type="button" className="btn !rounded-xl !px-3 !py-1.5 text-sm" onClick={applyQuick}>Fill</button>
          </div>
        )}

        <div className="card rise text-center !py-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{mode === 'items' ? 'Total (items + tax)' : 'Amount'}</p>
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="text-3xl font-bold text-slate-300">{currency === 'INR' ? '₹' : ''}</span>
            {mode === 'items' ? (
              <span className="text-[56px] font-bold leading-none tracking-[-0.02em]">{total || 0}</span>
            ) : (
              <input className="w-44 bg-transparent text-center text-[56px] font-bold leading-none tracking-[-0.02em] outline-none placeholder:text-slate-300" type="number" step="0.01" min="0" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus={!editing} />
            )}
            {!editing && <select className="rounded-xl bg-slate-100 px-2 py-1 text-sm font-semibold outline-none" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select>}
          </div>
          <label className="mt-3 flex items-center justify-center gap-2 text-sm text-slate-500">
            <input type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} /> Money received (refund or deposit back)
          </label>
          {currency !== gcur && <p className="mt-2 text-xs text-slate-500">Converted to {gcur} at today's rate when saved.</p>}
          <input className="mx-auto mt-4 block w-full max-w-xs border-b border-slate-200 bg-transparent pb-2 text-center text-lg font-medium outline-none placeholder:text-slate-400 focus:border-emerald-500" placeholder="What was it for?" value={desc} onChange={(e) => setDesc(e.target.value)} required />
        </div>

        <div className="rise">
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Category</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {CATEGORIES.map((c) => (
              <button type="button" key={c} onClick={() => setCategory(c)} className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium capitalize transition active:scale-90 ${category === c ? 'bg-[var(--accent)] text-[var(--sheet-bg)] shadow-lg' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
                <Ico n={CAT[c]?.icon ?? 'general'} size={16} />{c}
              </button>
            ))}
          </div>
        </div>

        <div className="card rise grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">{received ? 'Received by' : 'Paid by'}
            <select className="input mt-1 !text-[var(--fg)] normal-case tracking-normal" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>{members.map((m) => <option key={m.user_id} value={m.user_id}>{nameOf(m)}</option>)}{!editing && members.length > 1 && <option value="*">More than one</option>}</select>
          </label>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Date
            <input className="input mt-1 !text-[var(--fg)]" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        {paidBy === '*' && (
          <div className="card space-y-2">
            <p className="text-sm text-slate-500">How much did each person {received ? 'receive' : 'pay'}? It is saved as one entry per person.</p>
            {members.map((m) => (
              <label key={m.user_id} className="flex items-center gap-3 text-sm">
                <span className="flex-1">{nameOf(m)}</span>
                <input className="input !w-28 !py-2 text-right" type="number" step="0.01" min="0" inputMode="decimal" placeholder="0" value={payers[m.user_id] ?? ''} onChange={(e) => setPayers({ ...payers, [m.user_id]: e.target.value })} />
              </label>
            ))}
          </div>
        )}

        <div className="card rise space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Split</p>
          <div className="flex gap-1 rounded-2xl bg-slate-100 p-1 text-sm">
            {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
              <button type="button" key={m} onClick={() => setMode(m)} className={`relative flex-1 rounded-xl py-2 font-semibold ${mode === m ? 'accent' : 'text-slate-500'}`}>
                {mode === m && <motion.span layoutId="modepill" transition={spring} className="pill-on absolute inset-0 rounded-xl" />}
                <span className="relative">{MODE_LABEL[m]}</span>
              </button>
            ))}
          </div>
          <div className="space-y-1">
            {members.map((m, mi) => (
              <motion.div key={m.user_id} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: mi * 0.05 }} className={`flex items-center gap-3 rounded-2xl p-2 transition ${sel[m.user_id] ? 'bg-emerald-50/60' : ''}`}>
                <button type="button" onClick={() => setSel({ ...sel, [m.user_id]: !sel[m.user_id] })} className="flex flex-1 items-center gap-3 text-left">
                  <Avatar name={m.profiles.name} size={38} />
                  <span className="flex-1 font-medium">{nameOf(m)}</span>
                  <motion.span animate={{ scale: sel[m.user_id] ? [1, 1.35, 1] : 1, backgroundColor: sel[m.user_id] ? 'var(--primary-solid)' : 'rgba(142,142,147,.45)' }} transition={{ duration: 0.3 }} className="flex h-6 w-6 items-center justify-center rounded-full text-sm text-white">{sel[m.user_id] ? '✓' : ''}</motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {sel[m.user_id] && (mode === 'exact' || mode === 'percent' || mode === 'shares') && (
                    <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="flex items-center gap-1">
                      <input className="w-20 rounded-xl bg-white px-2 py-1.5 text-right text-sm outline-none ring-1 ring-slate-200 focus:ring-2 focus:ring-emerald-500" type="number" step="0.01" inputMode="decimal" value={vals[m.user_id] ?? ''} onChange={(e) => setVals({ ...vals, [m.user_id]: e.target.value })} placeholder={mode === 'shares' ? '1' : '0'} />
                      <span className="w-6 text-xs text-slate-400">{unit}</span>
                    </motion.div>
                  )}
                </AnimatePresence>
                {sel[m.user_id] && mode !== 'exact' && <span className="w-20 text-right text-sm font-semibold text-slate-600"><AnimatedNumber value={preview[m.user_id] ?? 0} format={(n) => fmt(n, currency)} /></span>}
              </motion.div>
            ))}
          </div>

          {mode === 'items' && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-500">Add each item and tap who shared it. Tax/tip is split in proportion.</p>
              {items.map((it, i) => (
                <motion.div key={i} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-2 rounded-2xl bg-slate-50 p-3">
                  <div className="flex gap-2">
                    <input className="input !py-2" placeholder="Item" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                    <input className="input !w-24 !py-2 text-right" type="number" step="0.01" inputMode="decimal" placeholder="0.00" value={it.price} onChange={(e) => setItem(i, { price: e.target.value })} />
                    <button type="button" aria-label="Remove item" className="px-1 text-slate-400" onClick={() => setItems(items.filter((_, k) => k !== i))}>✕</button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chosen.map((m) => {
                      const on = it.who.includes(m.user_id)
                      return (
                        <button type="button" key={m.user_id} onClick={() => setItem(i, { who: on ? it.who.filter((u) => u !== m.user_id) : [...it.who, m.user_id] })}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition active:scale-90 ${on ? 'bg-emerald-500 text-white' : 'bg-white text-slate-500 ring-1 ring-slate-200'}`}>{nameOf(m)}</button>
                      )
                    })}
                  </div>
                </motion.div>
              ))}
              <div className="flex gap-2">
                <button type="button" className="btn-ghost flex-1 !py-2 text-sm" onClick={() => setItems([...items, { name: '', price: '', who: chosen.map((m) => m.user_id) }])}>+ Add item</button>
                <input className="input !w-40 !py-2 text-right text-sm" type="number" step="0.01" inputMode="decimal" placeholder="Tax / tip" value={extra} onChange={(e) => setExtra(e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <details className="card rise group">
          <summary className="cursor-pointer list-none font-semibold text-slate-700">More options <span className="text-slate-400">· notes, repeat, receipt</span></summary>
          <div className="mt-3 space-y-3">
            <textarea className="input" rows={2} placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
                <select className="input" value={recurring} onChange={(e) => setRecurring(e.target.value as '' | 'weekly' | 'monthly')}>
                  <option value="">Does not repeat</option><option value="weekly">Repeats weekly</option><option value="monthly">Repeats monthly</option>
                </select>
                <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 p-4 text-sm text-slate-500">
                  <Ico n="camera" size={26} />
                  <span className="flex-1">{file ? file.name : mode === 'items' ? 'Scan a bill — we will list the items' : 'Attach a receipt — we will read the total'}</span>
                  <input className="hidden" type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])} />
                </label>
                {ocrBusy && <p className="text-xs text-slate-500">Reading receipt…</p>}
          </div>
        </details>

        {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}

        <motion.div initial={{ y: 100 }} animate={{ y: 0 }} transition={{ ...spring, delay: 0.25 }} className="fade-bottom fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
          <button className="btn mx-auto w-full max-w-lg !py-4 text-lg" disabled={busy || ocrBusy}>{busy ? 'Saving…' : editing ? 'Save changes' : total > 0 ? `Save · ${fmt(total, currency)}` : 'Save expense'}</button>
        </motion.div>
      </form>
    </div>
  )
}
