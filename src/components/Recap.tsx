import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { AnimatedNumber, spring } from './ui'
import { fmt } from '../lib/money'
import type { Expense } from '../lib/types'

const BG = ['#0071e3', '#af52de', '#ff375f', '#248a3d']
const SECONDS = 4

/** The newest month that has expenses, as story cards. Tap the right side to go on, the left to go back. */
export default function Recap({ expenses, names, cur, onClose }: { expenses: Expense[]; names: Record<string, string>; cur: string; onClose: () => void }) {
  const [i, setI] = useState(0)
  const month = expenses.map((e) => e.expense_date.slice(0, 7)).sort().at(-1)!
  const list = expenses.filter((e) => e.expense_date.startsWith(month))
  const sum = (by: (e: Expense) => string) => {
    const out: Record<string, number> = {}
    for (const e of list) out[by(e)] = (out[by(e)] ?? 0) + e.amount
    return Object.entries(out).sort((a, b) => b[1] - a[1])[0]
  }
  const total = list.reduce((s, e) => s + e.amount, 0)
  const big = [...list].sort((a, b) => b.amount - a.amount)[0]
  const [cat, catAmount] = sum((e) => e.category)
  const [payer, paid] = sum((e) => e.paid_by)
  const title = new Date(month + '-01T00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const cards = [
    { icon: '🧾', label: `Spent in ${title}`, value: total, note: `${list.length} expense${list.length > 1 ? 's' : ''}` },
    { icon: '💎', label: 'Biggest expense', value: big.amount, note: big.description },
    { icon: '🏆', label: `Top category: ${cat[0].toUpperCase() + cat.slice(1)}`, value: catAmount, note: `${Math.round((catAmount / total) * 100)}% of the month` },
    { icon: '👑', label: `${names[payer] ?? 'Someone'} paid the most`, value: paid, note: `${Math.round((paid / total) * 100)}% of the month` },
  ]
  const go = (d: number) => { const n = i + d; if (n >= cards.length) onClose(); else setI(Math.max(0, n)) }

  useEffect(() => {
    const t = setTimeout(() => go(1), SECONDS * 1000)
    return () => clearTimeout(t)
  }, [i])
  const c = cards[i]

  return createPortal(
    <motion.div role="dialog" aria-label={`Recap of ${title}`} className="fixed inset-0 z-[60] flex select-none flex-col text-white"
      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, backgroundColor: BG[i] }}
      onClick={(e) => go(e.clientX < window.innerWidth / 3 ? -1 : 1)}>
      <div className="flex gap-1 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {cards.map((_, k) => (
          <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
            <motion.span key={`${k}-${i}`} className="block h-full bg-white" initial={{ width: k < i ? '100%' : '0%' }}
              animate={{ width: k <= i ? '100%' : '0%' }} transition={{ duration: k === i ? SECONDS : 0, ease: 'linear' }} />
          </span>
        ))}
      </div>
      <button aria-label="Close recap" className="mr-4 mt-3 self-end text-2xl" onClick={(e) => { e.stopPropagation(); onClose() }}>✕</button>
      <motion.div key={i} className="flex flex-1 flex-col items-center justify-center px-8 pb-16 text-center" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
        <span className="text-7xl">{c.icon}</span>
        <p className="mt-6 text-lg font-semibold text-white/80">{c.label}</p>
        <p className="mt-2 text-[44px] font-bold leading-tight tabular-nums"><AnimatedNumber value={c.value} format={(n) => fmt(n, cur)} /></p>
        <p className="mt-2 text-white/80">{c.note}</p>
      </motion.div>
    </motion.div>,
    document.body,
  )
}
