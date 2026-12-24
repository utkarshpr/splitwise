import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, animate, motion, useScroll, useTransform } from 'motion/react'
import { Ico, type IconName } from './icons'
export { Ico }
export { ThemeToggle } from './ThemeSheet'

const PAIRS = ['#0071e3', '#34c759', '#ff9f0a', '#af52de', '#ff375f', '#5ac8fa', '#30b0c7', '#8e8e93']

export function Avatar({ name, size = 36, ring = false }: { name: string; size?: number; ring?: boolean }) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${ring ? 'ring-2 ring-[var(--app-bg)]' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.42, background: PAIRS[h % PAIRS.length] }}
    >
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

export const CAT: Record<string, { icon: IconName; color: string }> = {
  general: { icon: 'general', color: '#8e8e93' },
  food: { icon: 'food', color: '#f97316' },
  groceries: { icon: 'groceries', color: '#65a30d' },
  rent: { icon: 'rent', color: '#6366f1' },
  travel: { icon: 'travel', color: '#0ea5e9' },
  fuel: { icon: 'fuel', color: '#d97706' },
  shopping: { icon: 'shopping', color: '#ec4899' },
  entertainment: { icon: 'entertainment', color: '#a855f7' },
  bills: { icon: 'bills', color: '#ca8a04' },
  health: { icon: 'health', color: '#f43f5e' },
}

export function CatIcon({ category, size = 44 }: { category: string; size?: number }) {
  const c = CAT[category] ?? CAT.general
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, color: c.color, background: `color-mix(in srgb, ${c.color} 15%, var(--surface))` }}>
      <Ico n={c.icon} size={Math.round(size * 0.5)} />
    </span>
  )
}

export function Logo({ size = 56 }: { size?: number; float?: boolean }) {
  return (
    <motion.span initial={{ scale: 0.4, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 16 }}
      whileTap={{ scale: 0.9, rotate: 8 }} className="inline-flex items-center justify-center"
      style={{ width: size, height: size, borderRadius: '24%', fontSize: size * 0.56, fontWeight: 600, background: 'var(--primary)', color: 'var(--on-primary)' }}>
      ₹
    </motion.span>
  )
}


export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const [v, setV] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    const c = animate(prev.current, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: (x) => setV(x) })
    prev.current = value
    return () => c.stop()
  }, [value])
  return <>{format(v)}</>
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />
}

type T = { id: number; msg: string }
const listeners = new Set<(t: T) => void>()
export const toast = (msg: string) => listeners.forEach((l) => l({ id: Math.random(), msg }))

export function ToastHost() {
  const [items, setItems] = useState<T[]>([])
  useEffect(() => {
    const l = (t: T) => {
      setItems((x) => [...x, t])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 2600)
    }
    listeners.add(l)
    return () => { listeners.delete(l) }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-50 flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: -24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className="rounded-full bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-2xl shadow-slate-900/30">
            {t.msg}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

type Cel = { id: number; label?: string }
const celListeners = new Set<(c: Cel) => void>()
export const haptic = (p: number | number[] = 8) => navigator.vibrate?.(p)
/** Apple-style success moment: a blurred card with a drawn checkmark. */
export function burst(label?: string) {
  celListeners.forEach((l) => l({ id: Math.random(), label }))
  haptic([12, 40, 14])
}

export function CelebrateHost() {
  const [c, setC] = useState<Cel | null>(null)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const l = (x: Cel) => { setC(x); clearTimeout(t); t = setTimeout(() => setC(null), 1250) }
    celListeners.add(l)
    return () => { celListeners.delete(l) }
  }, [])
  return (
    <AnimatePresence>
      {c && (
        <motion.div key={c.id} className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-black/10 backdrop-blur-[2px]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <motion.div initial={{ scale: 0.6, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.92, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="flex min-w-[132px] flex-col items-center gap-3 rounded-[28px] bg-white/85 px-8 py-7 shadow-[0_20px_60px_rgba(0,0,0,.18)] ring-1 ring-black/5 backdrop-blur-2xl dark:bg-[#2c2c2e]/90">
            <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
              <motion.circle cx="32" cy="32" r="28" stroke="var(--good)" strokeWidth="4" initial={{ pathLength: 0, opacity: 0.4 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} />
              <motion.path d="M20 33l8 8 16-17" stroke="var(--good)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.38, delay: 0.3, ease: 'easeOut' }} />
            </svg>
            {c.label && <p className="text-[15px] font-semibold text-[var(--fg)]">{c.label}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** iOS large-title navigation: the bar blurs in and the small title fades up as you scroll. */
export function NavBar({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const { scrollY } = useScroll()
  const bg = useTransform(scrollY, [0, 48], [0, 1])
  const op = useTransform(scrollY, [56, 104], [0, 1])
  const ty = useTransform(scrollY, [56, 104], [10, 0])
  return (
    <div className="no-print fixed inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)]">
      <motion.div style={{ opacity: bg }} className="absolute inset-0 border-b border-[var(--border)] bg-[var(--app-bg)]/75 backdrop-blur-xl" />
      <div className="relative mx-auto flex h-14 max-w-lg items-center justify-between px-4">
        <div className="flex min-w-[88px] items-center">{left}</div>
        <motion.div style={{ opacity: op, y: ty }} className="truncate px-2 text-[17px] font-semibold">{title}</motion.div>
        <div className="flex min-w-[88px] items-center justify-end gap-2">{right}</div>
      </div>
    </div>
  )
}

export const spring = { type: 'spring', stiffness: 300, damping: 26 } as const

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 pt-24 text-center">
      <div className="card py-10">
        <p className="font-semibold">Couldn’t load your data</p>
        <p className="mt-2 break-words px-4 text-sm text-slate-500">{message}</p>
        <button className="btn mt-4" onClick={retry}>Try again</button>
        <a href="/" className="mt-3 block text-sm text-slate-500 underline">Home</a>
      </div>
    </div>
  )
}
