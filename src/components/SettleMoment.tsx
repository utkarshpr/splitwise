import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AnimatedNumber, Avatar, haptic, spring } from './ui'
import { fmt } from '../lib/money'

type S = { id: number; from: string; to: string; amount: number; cur: string }
let show: (s: S) => void = () => {}
export const settleMoment = (s: Omit<S, 'id'>) => { show({ ...s, id: Math.random() }); haptic([12, 40, 14]) }

/** Payer and payee slide together, coins cross over and the amount counts down to zero. */
export function SettleHost() {
  const [s, setS] = useState<S | null>(null)
  useEffect(() => { show = setS }, [])
  return <AnimatePresence>{s && <Moment key={s.id} s={s} done={() => setS(null)} />}</AnimatePresence>
}

function Moment({ s, done }: { s: S; done: () => void }) {
  const still = useReducedMotion()
  const [left, setLeft] = useState(s.amount)
  useEffect(() => {
    const a = setTimeout(() => setLeft(0), 700)
    const b = setTimeout(done, 2600)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [])
  return (
    <motion.div role="status" onClick={done} className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[var(--app-bg)]/90 backdrop-blur-md"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="relative flex w-64 items-center justify-between">
        <motion.div initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={spring}><Avatar name={s.from} size={72} /></motion.div>
        {!still && [0, 1, 2, 3, 4].map((i) => (
          <motion.span key={i} className="absolute left-7 flex h-7 w-7 items-center justify-center rounded-full bg-[#ffcc00] text-sm font-bold text-[#7a5600] shadow"
            initial={{ x: 0, y: 0, opacity: 0, rotateY: 0 }} animate={{ x: 176, y: [0, -56, 0], opacity: [0, 1, 1, 0], rotateY: 720 }}
            transition={{ duration: 0.9, delay: 0.35 + i * 0.13, ease: 'easeInOut' }}>₹</motion.span>
        ))}
        <motion.div initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={spring}><Avatar name={s.to} size={72} /></motion.div>
      </div>
      <p className="mt-8 text-[44px] font-bold tabular-nums"><AnimatedNumber value={left} format={(n) => fmt(n, s.cur)} /></p>
      <p className="mt-1 text-slate-500">{s.from} paid {s.to} {fmt(s.amount, s.cur)}</p>
    </motion.div>
  )
}
