import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { convertToInr, distribute, fmt } from '../lib/money'
import { saveExpense } from '../lib/queue'
import { CATEGORIES, type Member } from '../lib/types'
import { AnimatePresence, motion } from 'motion/react'
import { Avatar, CAT, Icon, burst, spring } from '../components/ui'

type Mode = 'equal' | 'exact' | 'percent' | 'shares'
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB']

function parseReceipt(text: string) {
  const nums = (s: string) => [...s.matchAll(/\d[\d,]*\.\d{2}/g)].map((m) => parseFloat(m[0].replace(/,/g, '')))
  const totalLine = text.split('\n').filter((l) => /total|amount due|grand/i.test(l)).flatMap(nums)
  const all = nums(text)
  return totalLine.length ? Math.max(...totalLine) : all.length ? Math.max(...all) : 0
}

export default function AddExpense() {
  const { id } = useParams()
  const nav = useNavigate()
  const { session } = useAuth()
  const me = session!.user.id
  const [members, setMembers] = useState<Member[]>([])
  const [desc, setDesc] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [category, setCategory] = useState('general')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [paidBy, setPaidBy] = useState(me)
  const [mode, setMode] = useState<Mode>('equal')
  const [sel, setSel] = useState<Record<string, boolean>>({})
  const [vals, setVals] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [recurring, setRecurring] = useState<'' | 'weekly' | 'monthly'>('')
  const [file, setFile] = useState<File | null>(null)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    supabase.from('group_members').select('*, profiles(id,name)').eq('group_id', id).then(({ data }) => {
      const m = (data ?? []) as Member[]
      setMembers(m)
      setSel(Object.fromEntries(m.map((x) => [x.user_id, true])))
    })
  }, [id])

  const nameOf = (m: Member) => (m.user_id === me ? 'You' : m.profiles.name)
  const total = parseFloat(amount) || 0
  const chosen = members.filter((m) => sel[m.user_id])

  const preview = useMemo(() => {
    const w: Record<string, number> = {}
    for (const m of chosen) {
      const v = parseFloat(vals[m.user_id] ?? '')
      w[m.user_id] = mode === 'equal' ? 1 : isNaN(v) ? (mode === 'shares' ? 1 : 0) : v
    }
    return mode === 'exact' ? w : distribute(total, w)
  }, [chosen, vals, mode, total])

  const scan = async (f: File) => {
    setFile(f); setOcrBusy(true)
    try {
      const { recognize } = await import('tesseract.js')
      const { data } = await recognize(f, 'eng')
      const t = parseReceipt(data.text)
      if (t && !amount) setAmount(String(t))
      if (!desc) setDesc('Receipt')
    } catch { /* OCR is best-effort */ }
    setOcrBusy(false)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!chosen.length) return setErr('Pick at least one person to split with')
    if (total <= 0) return setErr('Enter an amount')
    const sum = Object.values(preview).reduce((s, v) => s + v, 0)
    if (mode === 'exact' && Math.abs(sum - total) > 0.01) return setErr(`Amounts add up to ${sum.toFixed(2)}, need ${total.toFixed(2)}`)
    if (mode === 'percent' && Math.abs(chosen.reduce((s, m) => s + (parseFloat(vals[m.user_id]) || 0), 0) - 100) > 0.01) return setErr('Percentages must add up to 100')

    setBusy(true)
    try {
      let inr = total
      let note = notes
      if (currency !== 'INR') {
        inr = await convertToInr(total, currency)
        note = `${note ? note + ' · ' : ''}Original: ${total} ${currency}`
      }
      const finalSplits = mode === 'exact' && currency === 'INR'
        ? preview
        : distribute(inr, mode === 'exact' ? Object.fromEntries(Object.entries(preview)) : Object.fromEntries(chosen.map((m) => [m.user_id, mode === 'equal' ? 1 : parseFloat(vals[m.user_id]) || (mode === 'shares' ? 1 : 0)])))

      let receipt_path: string | null = null
      if (file && navigator.onLine) {
        const path = `${id}/${crypto.randomUUID()}.${file.name.split('.').pop() || 'jpg'}`
        const up = await supabase.storage.from('receipts').upload(path, file)
        if (!up.error) receipt_path = path
      }
      const next = recurring ? new Date(new Date(date).getTime() + (recurring === 'weekly' ? 7 : 30) * 864e5).toISOString().slice(0, 10) : null
      const queued = await saveExpense({
        group_id: id!, description: desc.trim(), amount: inr, paid_by: paidBy, category, expense_date: date,
        notes: note || null, receipt_path, recurring: recurring || null, next_due: next,
        splits: Object.entries(finalSplits).map(([user_id, amount]) => ({ user_id, amount })),
      })
      if (queued) alert('You are offline — expense saved on this device and will sync when you reconnect.')
      if (!queued) { burst(); await new Promise((r) => setTimeout(r, 450)) }
      nav(`/g/${id}`, { replace: true })
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String((ex as { message?: string })?.message ?? ex))
      setBusy(false)
    }
  }

  const unit = mode === 'percent' ? '%' : mode === 'shares' ? 'sh' : currency === 'INR' ? '₹' : currency

  return (
    <div className="mx-auto max-w-lg pb-32">
      <div className="flex items-center gap-3 p-4">
        <Link to={`/g/${id}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-900/5" aria-label="Back">{Icon.back}</Link>
        <h1 className="text-xl font-extrabold tracking-tight">New expense</h1>
      </div>
      <form onSubmit={submit} className="space-y-4 px-4">
        <div className="card rise text-center !py-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Amount</p>
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="text-3xl font-bold text-slate-300">{currency === 'INR' ? '₹' : ''}</span>
            <input className="w-44 bg-transparent text-center text-5xl font-extrabold tracking-tight outline-none placeholder:text-slate-200" type="number" step="0.01" min="0" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus />
            <select className="rounded-xl bg-slate-100 px-2 py-1 text-sm font-semibold outline-none" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          {currency !== 'INR' && <p className="mt-2 text-xs text-slate-500">Converted to INR at today's rate on save.</p>}
          <input className="mx-auto mt-4 block w-full max-w-xs border-b border-slate-200 bg-transparent pb-2 text-center text-lg font-medium outline-none placeholder:text-slate-300 focus:border-emerald-500" placeholder="What was it for?" value={desc} onChange={(e) => setDesc(e.target.value)} required />
        </div>

        <div className="rise">
          <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Category</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {CATEGORIES.map((c) => (
              <button type="button" key={c} onClick={() => setCategory(c)} className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium capitalize transition active:scale-90 ${category === c ? 'bg-slate-900 text-white shadow-lg' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
                <span>{CAT[c]?.icon}</span>{c}
              </button>
            ))}
          </div>
        </div>

        <div className="card rise grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Paid by
            <select className="input mt-1 !text-slate-900 normal-case tracking-normal" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>{members.map((m) => <option key={m.user_id} value={m.user_id}>{nameOf(m)}</option>)}</select>
          </label>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">Date
            <input className="input mt-1 !text-slate-900" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div className="card rise space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Split</p>
          <div className="flex gap-1 rounded-2xl bg-slate-100 p-1 text-sm">
            {(['equal', 'exact', 'percent', 'shares'] as Mode[]).map((m) => (
              <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-xl py-2 font-semibold capitalize transition ${mode === m ? 'bg-white text-emerald-600 shadow' : 'text-slate-500'}`}>{m === 'equal' ? 'Equal' : m}</button>
            ))}
          </div>
          <div className="space-y-1">
            {members.map((m, mi) => (
              <motion.div key={m.user_id} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: mi * 0.05 }} className={`flex items-center gap-3 rounded-2xl p-2 transition ${sel[m.user_id] ? 'bg-emerald-50/60' : ''}`}>
                <button type="button" onClick={() => setSel({ ...sel, [m.user_id]: !sel[m.user_id] })} className="flex flex-1 items-center gap-3 text-left">
                  <Avatar name={m.profiles.name} size={38} />
                  <span className="flex-1 font-medium">{nameOf(m)}</span>
                  <motion.span animate={{ scale: sel[m.user_id] ? [1, 1.35, 1] : 1, backgroundColor: sel[m.user_id] ? '#10b981' : '#e2e8f0' }} transition={{ duration: 0.3 }} className="flex h-6 w-6 items-center justify-center rounded-full text-sm text-white">{sel[m.user_id] ? '✓' : ''}</motion.span>
                </button>
                <AnimatePresence initial={false}>{sel[m.user_id] && mode !== 'equal' && (
                  <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="flex items-center gap-1">
                    <input className="w-20 rounded-xl bg-white px-2 py-1.5 text-right text-sm outline-none ring-1 ring-slate-200 focus:ring-2 focus:ring-emerald-500" type="number" step="0.01" inputMode="decimal" value={vals[m.user_id] ?? ''} onChange={(e) => setVals({ ...vals, [m.user_id]: e.target.value })} placeholder={mode === 'shares' ? '1' : '0'} />
                    <span className="w-6 text-xs text-slate-400">{unit}</span>
                  </motion.div>
                )}</AnimatePresence>
                {sel[m.user_id] && mode !== 'exact' && <span className="w-20 text-right text-sm font-semibold text-slate-600">{fmt(preview[m.user_id] ?? 0, currency)}</span>}
              </motion.div>
            ))}
          </div>
        </div>

        <details className="card rise group">
          <summary className="cursor-pointer list-none font-semibold text-slate-700">More options <span className="text-slate-400">· notes, repeat, receipt</span></summary>
          <div className="mt-3 space-y-3">
            <textarea className="input" rows={2} placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <select className="input" value={recurring} onChange={(e) => setRecurring(e.target.value as '' | 'weekly' | 'monthly')}>
              <option value="">Does not repeat</option><option value="weekly">Repeats weekly</option><option value="monthly">Repeats monthly</option>
            </select>
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 p-4 text-sm text-slate-500">
              <span className="text-2xl">📷</span>
              <span className="flex-1">{file ? file.name : 'Attach a receipt — we will read the total'}</span>
              <input className="hidden" type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])} />
            </label>
            {ocrBusy && <p className="text-xs text-slate-500">Reading receipt…</p>}
          </div>
        </details>

        {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}

        <motion.div initial={{ y: 100 }} animate={{ y: 0 }} transition={{ ...spring, delay: 0.25 }} className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#f5f7fb] via-[#f5f7fb]/95 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
          <button className="btn mx-auto w-full max-w-lg !py-4 text-lg" disabled={busy || ocrBusy}>{busy ? 'Saving…' : total > 0 ? `Save · ${fmt(total, currency)}` : 'Save expense'}</button>
        </motion.div>
      </form>
    </div>
  )
}
