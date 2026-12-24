import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { supabase } from '../lib/supabase'
import { fmt } from '../lib/money'
import { Avatar, CatIcon, Ico, spring, toast } from './ui'
import type { Comment, Expense, Reaction } from '../lib/types'

const EMOJIS = ['👍', '❤️', '😂', '😮', '💸']

type Props = {
  expense: Expense | null; names: Record<string, string>; cur: string; me: string; isAdmin: boolean
  onClose: () => void; onChanged: () => void
}

export default function ExpenseSheet({ expense, names, cur, me, isAdmin, onClose, onChanged }: Props) {
  const [comments, setComments] = useState<Comment[]>([])
  const [reactions, setReactions] = useState<Reaction[]>([])
  const [text, setText] = useState('')
  const eid = expense?.id

  const load = useCallback(async () => {
    if (!eid) return
    const [c, r] = await Promise.all([
      supabase.from('comments').select('*').eq('expense_id', eid).order('created_at'),
      supabase.from('reactions').select('*').eq('expense_id', eid),
    ])
    setComments(c.data ?? []); setReactions(r.data ?? [])
  }, [eid])

  useEffect(() => {
    setComments([]); setReactions([]); setText('')
    if (!eid) return
    load()
    const ch = supabase.channel(`sheet-${eid}`)
    for (const table of ['comments', 'reactions']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => load())
    ch.subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [eid, load])

  const react = async (emoji: string) => {
    const mine = reactions.some((r) => r.user_id === me && r.emoji === emoji)
    setReactions(mine ? reactions.filter((r) => !(r.user_id === me && r.emoji === emoji)) : [...reactions, { expense_id: eid!, user_id: me, emoji }])
    if (mine) await supabase.from('reactions').delete().eq('expense_id', eid).eq('user_id', me).eq('emoji', emoji)
    else await supabase.from('reactions').insert({ expense_id: eid, emoji })
    navigator.vibrate?.(10)
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText('')
    const { error } = await supabase.from('comments').insert({ expense_id: eid, body })
    if (error) toast(error.message); else load()
  }

  const del = async () => {
    if (!confirm('Delete this expense?')) return
    const { data, error } = await supabase.from('splitit_expenses').delete().eq('id', eid).select('id')
    if (error || !data?.length) return toast(error ? `Not deleted: ${error.message}` : 'Not deleted: only the creator or an admin can delete this')
    onClose(); onChanged()
  }

  const receipt = async () => {
    const { data } = await supabase.storage.from('receipts').createSignedUrl(expense!.receipt_path!, 300)
    if (data) window.open(data.signedUrl, '_blank')
  }

  const canEdit = expense && (expense.created_by === me || isAdmin)

  return (
    <AnimatePresence>
      {expense && (
        <>
          <motion.div key="bd" className="no-print fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div key="sheet" className="no-print fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88vh] max-w-lg overflow-y-auto rounded-t-[2rem] bg-white p-5 pb-8 shadow-2xl dark:bg-[#1b1e27]"
            style={{ backgroundColor: 'var(--sheet-bg, #fff)' }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={spring}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 120 && onClose()}>
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center gap-3">
              <CatIcon category={expense.category} size={52} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-extrabold tracking-tight">{expense.description}</h2>
                <p className="text-sm text-slate-500">{new Date(expense.expense_date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · {expense.category}</p>
              </div>
              <div className="text-right"><div className="text-2xl font-extrabold">{fmt(expense.amount, cur)}</div></div>
            </div>
            {expense.original_currency && expense.original_amount && (
              <p className="mt-2 rounded-xl bg-indigo-100 px-3 py-1.5 text-xs font-medium text-indigo-700">
                Originally {expense.original_amount} {expense.original_currency} @ {Number(expense.fx_rate).toFixed(4)}
              </p>
            )}
            <p className="mt-3 text-sm text-slate-500"><b className="text-[var(--fg)]">{names[expense.paid_by]}</b> {expense.amount < 0 ? 'received' : 'paid'} {fmt(Math.abs(expense.amount), cur)}</p>

            <div className="mt-3 divide-y divide-slate-100 rounded-2xl bg-slate-50">
              {expense.expense_splits.map((s) => (
                <div key={s.user_id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={names[s.user_id] ?? '?'} size={28} />
                  <span className="flex-1 text-sm">{names[s.user_id]}</span>
                  <b className="text-sm">{fmt(s.amount, cur)}</b>
                </div>
              ))}
            </div>

            {expense.items && expense.items.length > 0 && (
              <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Items</p>
                {expense.items.map((it, i) => (
                  <div key={i} className="flex justify-between py-0.5"><span>{it.name} <span className="text-xs text-slate-400">({it.who.map((u) => names[u]).join(', ')})</span></span><b>{fmt(it.price, cur)}</b></div>
                ))}
              </div>
            )}
            {expense.notes && <p className="mt-3 text-sm text-slate-500">📝 {expense.notes}</p>}

            <div className="mt-4 flex flex-wrap gap-2">
              {EMOJIS.map((em) => {
                const n = reactions.filter((r) => r.emoji === em).length
                const mine = reactions.some((r) => r.emoji === em && r.user_id === me)
                return (
                  <motion.button key={em} whileTap={{ scale: 0.8 }} animate={{ scale: mine ? 1.08 : 1 }} onClick={() => react(em)}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 transition ${mine ? 'bg-emerald-50 ring-emerald-500' : 'bg-slate-50 ring-slate-200'}`}>
                    {em}{n > 0 && <span className="ml-1 font-semibold">{n}</span>}
                  </motion.button>
                )
              })}
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Comments</p>
              <div className="space-y-2">
                {comments.map((c) => (
                  <div key={c.id} className={`flex gap-2 ${c.user_id === me ? 'flex-row-reverse' : ''}`}>
                    <Avatar name={names[c.user_id] ?? '?'} size={28} />
                    <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${c.user_id === me ? 'bg-[var(--accent)] text-[var(--sheet-bg)]' : 'bg-slate-100'}`}>
                      {c.user_id !== me && <div className="text-[11px] font-semibold opacity-60">{names[c.user_id]}</div>}
                      {c.body}
                    </div>
                  </div>
                ))}
                {!comments.length && <p className="text-sm text-slate-400">No comments yet.</p>}
              </div>
              <form onSubmit={send} className="mt-3 flex gap-2">
                <input className="input" placeholder="Add a comment…" value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn !px-4">Send</button>
              </form>
            </div>

            <div className="mt-5 flex gap-2">
              {expense.receipt_path && <button className="btn-ghost flex-1" onClick={receipt}><Ico n="receipt" size={18} /> Receipt</button>}
              {canEdit && <Link to={`/g/${expense.group_id}/edit/${expense.id}`} className="btn-ghost flex-1"><Ico n="edit" size={18} /> Edit</Link>}
              {canEdit && <button className="btn-ghost flex-1 !text-rose-500 !shadow-[inset_0_0_0_1px_var(--error)]" onClick={del}><Ico n="trash" size={18} /> Delete</button>}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
