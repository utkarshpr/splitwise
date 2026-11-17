import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, animate, motion } from 'motion/react'
import { setTheme } from '../lib/theme'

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

export const CAT: Record<string, { icon: string; bg: string }> = {
  general: { icon: '🧾', bg: 'bg-slate-100' },
  food: { icon: '🍜', bg: 'bg-orange-100' },
  groceries: { icon: '🛒', bg: 'bg-lime-100' },
  rent: { icon: '🏠', bg: 'bg-indigo-100' },
  travel: { icon: '✈️', bg: 'bg-sky-100' },
  fuel: { icon: '⛽', bg: 'bg-amber-100' },
  shopping: { icon: '🛍️', bg: 'bg-pink-100' },
  entertainment: { icon: '🎬', bg: 'bg-purple-100' },
  bills: { icon: '💡', bg: 'bg-yellow-100' },
  health: { icon: '💊', bg: 'bg-rose-100' },
}

export function CatIcon({ category, size = 44 }: { category: string; size?: number }) {
  const c = CAT[category] ?? CAT.general
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-2xl ${c.bg}`} style={{ width: size, height: size, fontSize: size * 0.5 }}>
      {c.icon}
    </span>
  )
}

export function Logo({ size = 56, float = false }: { size?: number; float?: boolean }) {
  return (
    <span className={`${float ? 'logo-float ' : ''}inline-flex items-center justify-center text-white`}
      style={{ width: size, height: size, borderRadius: '24%', fontSize: size * 0.56, fontWeight: 600, background: '#0071e3' }}>
      ₹
    </span>
  )
}

export function ThemeToggle({ className = '' }: { className?: string; tone?: 'glass' | 'page' }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const flip = () => { const n = dark ? 'light' : 'dark'; setTheme(n); setDark(!dark) }
  return (
    <motion.button type="button" onClick={flip} whileTap={{ scale: 0.8, rotate: 25 }} aria-label="Toggle theme"
      className={`flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg text-[var(--fg)] ring-1 ring-[var(--border)] ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={dark ? 'm' : 's'} initial={{ opacity: 0, rotate: -90, scale: 0.5 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 90, scale: 0.5 }} transition={{ duration: 0.2 }}>
          {dark ? '🌙' : '☀️'}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}

export const Icon = {
  share: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" /></svg>,
  download: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" /></svg>,
  back: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>,
  list: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>,
  scale: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M5 7h14M5 7l-3 8a3.5 3.5 0 0 0 6 0L5 7zm14 0l-3 8a3.5 3.5 0 0 0 6 0l-3-8z" /></svg>,
  chart: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  users: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></svg>,
  plus: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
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
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4">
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

export async function burst() {
  const confetti = (await import('canvas-confetti')).default
  const colors = ['#0071e3', '#34c759', '#ff9f0a', '#af52de', '#ff375f']
  confetti({ particleCount: 90, spread: 75, origin: { y: 0.65 }, colors, scalar: 0.9 })
  setTimeout(() => confetti({ particleCount: 50, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors }), 150)
  setTimeout(() => confetti({ particleCount: 50, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors }), 150)
  navigator.vibrate?.(30)
}

export const spring = { type: 'spring', stiffness: 300, damping: 26 } as const
