import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Ico } from './icons'
import { SKINS, getTheme, setSkin, setTheme, useIsDark, useSkin, type Theme } from '../lib/theme'

const spring = { type: 'spring', stiffness: 300, damping: 26 } as const
const haptic = (p: number | number[] = 8) => navigator.vibrate?.(p)

export function SkinGrid() {
  const skin = useSkin()
  return (
    <div className="grid grid-cols-2 gap-3">
      {SKINS.map((s, i) => {
        const on = skin === s.id
        return (
          <motion.button key={s.id} type="button" initial={{ opacity: 0, y: 14, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring, delay: i * 0.05 }}
            whileTap={{ scale: 0.95 }} onClick={() => { setSkin(s.id); haptic([8, 30, 8]) }}
            className={`relative overflow-hidden p-3 text-left ${on ? 'ring-2 ring-[var(--primary-solid)]' : 'ring-1 ring-[var(--border)]'}`}
            style={{ background: s.bg, borderRadius: 'var(--r-card)', color: s.id === 'neon' ? '#eeeeff' : '#1b1b2f' }}>
            <div className="mb-3 flex gap-1.5">
              {s.swatch.map((c) => <span key={c} className="h-5 w-5 rounded-full" style={{ background: c, borderRadius: s.id === 'pixel' ? 0 : 9999 }} />)}
            </div>
            <div className="text-[17px] font-bold leading-tight" style={{ fontFamily: s.font }}>{s.name}</div>
            <div className="text-xs opacity-70" style={{ fontFamily: s.font }}>{s.tagline}</div>
            {on && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary-solid)] text-white"><Ico n="check" size={14} strokeWidth={3} /></span>}
          </motion.button>
        )
      })}
    </div>
  )
}

export function ModeSwitch() {
  const [t, setT] = useState<Theme>(getTheme())
  return (
    <div className="flex gap-1 rounded-2xl bg-slate-100 p-1 text-sm">
      {(['system', 'light', 'dark'] as Theme[]).map((m) => (
        <button key={m} type="button" onClick={() => { setTheme(m); setT(m); haptic(6) }} className={`relative flex-1 rounded-xl py-2 font-semibold capitalize ${t === m ? '' : 'text-slate-500'}`}>
          {t === m && <motion.span layoutId="modeswitch" transition={spring} className="pill-on absolute inset-0 rounded-xl" />}
          <span className="relative">{m === 'system' ? 'Auto' : m}</span>
        </button>
      ))}
    </div>
  )
}

function ThemeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="bd" className="no-print fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div key="sh" className="no-print fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88vh] max-w-lg overflow-y-auto p-5 pb-8 shadow-2xl"
            style={{ background: 'var(--sheet-bg)', borderRadius: 'var(--r-card) var(--r-card) 0 0' }}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={spring}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 110 && onClose()}>
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300" />
            <h2 className="mb-1 text-[22px] font-bold">Appearance</h2>
            <p className="mb-4 text-sm text-slate-500">Pick a look — it changes the colours, font, shapes and icons.</p>
            <SkinGrid />
            <p className="mb-2 mt-5 text-[13px] font-medium text-slate-500">Mode</p>
            <ModeSwitch />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

/** Palette button (opens the theme sheet) + light/dark flip. */
export function ThemeToggle({ className = '' }: { className?: string; tone?: 'glass' | 'page' }) {
  const [open, setOpen] = useState(false)
  const dark = useIsDark()
  const base = `flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--fg)] ring-1 ring-[var(--border)] ${className}`
  return (
    <>
      <motion.button type="button" aria-label="Choose theme" whileTap={{ scale: 0.82, rotate: -20 }} onClick={() => { setOpen(true); haptic() }} className={base}>
        <Ico n="palette" size={18} />
      </motion.button>
      <motion.button type="button" aria-label="Toggle light or dark" whileTap={{ scale: 0.82, rotate: 25 }} onClick={() => { setTheme(dark ? 'light' : 'dark'); haptic() }} className={base}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={dark ? 'm' : 's'} className="flex" initial={{ opacity: 0, rotate: -90, scale: 0.5 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} exit={{ opacity: 0, rotate: 90, scale: 0.5 }} transition={{ duration: 0.18 }}>
            <Ico n={dark ? 'moon' : 'sun'} size={18} />
          </motion.span>
        </AnimatePresence>
      </motion.button>
      <ThemeSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}
