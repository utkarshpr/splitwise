import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { convertToInr, distribute, fmt } from '../lib/money'
import { saveExpense } from '../lib/queue'
import { CATEGORIES, type Member } from '../lib/types'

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
      nav(`/g/${id}`, { replace: true })
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String((ex as { message?: string })?.message ?? ex))
      setBusy(false)
    }
  }

  const unit = mode === 'percent' ? '%' : mode === 'shares' ? 'shares' : '₹'

  return (
    <div className="mx-auto max-w-lg p-4 pb-12">
      <Link to={`/g/${id}`} className="text-slate-500">‹ Back</Link>
      <h1 className="my-3 text-2xl font-bold">Add expense</h1>
      <form onSubmit={submit} className="space-y-3">
        <div className="card space-y-2">
          <input className="input" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} required />
          <div className="flex gap-2">
            <input className="input" type="number" step="0.01" min="0" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <select className="input !w-28" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          {currency !== 'INR' && <p className="text-xs text-slate-500">Will be converted to INR at today's rate.</p>}
          <div className="flex gap-2">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <label className="block text-sm text-slate-600">Paid by
            <select className="input mt-1" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>{members.map((m) => <option key={m.user_id} value={m.user_id}>{nameOf(m)}</option>)}</select>
          </label>
        </div>

        <div className="card space-y-2">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">
            {(['equal', 'exact', 'percent', 'shares'] as Mode[]).map((m) => (
              <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg py-1.5 capitalize ${mode === m ? 'bg-white font-semibold shadow-sm' : 'text-slate-600'}`}>{m === 'equal' ? 'Equally' : m}</button>
            ))}
          </div>
          {members.map((m) => (
            <div key={m.user_id} className="flex items-center gap-2">
              <input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={!!sel[m.user_id]} onChange={(e) => setSel({ ...sel, [m.user_id]: e.target.checked })} />
              <span className="flex-1">{nameOf(m)}</span>
              {sel[m.user_id] && mode !== 'equal' && (
                <div className="flex items-center gap-1">
                  <input className="input !w-24 !py-1.5 text-right" type="number" step="0.01" inputMode="decimal" value={vals[m.user_id] ?? ''} onChange={(e) => setVals({ ...vals, [m.user_id]: e.target.value })} placeholder={mode === 'shares' ? '1' : '0'} />
                  <span className="w-10 text-xs text-slate-500">{unit}</span>
                </div>
              )}
              {sel[m.user_id] && mode !== 'exact' && <span className="w-20 text-right text-sm text-slate-500">{fmt(preview[m.user_id] ?? 0, currency)}</span>}
            </div>
          ))}
        </div>

        <div className="card space-y-2">
          <textarea className="input" rows={2} placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <select className="input" value={recurring} onChange={(e) => setRecurring(e.target.value as '' | 'weekly' | 'monthly')}>
            <option value="">Does not repeat</option><option value="weekly">Repeats weekly</option><option value="monthly">Repeats monthly</option>
          </select>
          <label className="block text-sm text-slate-600">Receipt photo (auto-reads the total)
            <input className="mt-1 block w-full text-sm" type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files?.[0] && scan(e.target.files[0])} />
          </label>
          {ocrBusy && <p className="text-xs text-slate-500">Reading receipt…</p>}
        </div>

        {err && <p className="text-sm text-rose-600">{err}</p>}
        <button className="btn w-full" disabled={busy || ocrBusy}>{busy ? 'Saving…' : 'Save expense'}</button>
      </form>
    </div>
  )
}
