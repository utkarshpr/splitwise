import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { haptic } from './ui'

const TRIGGER = 72

/** Pull down from the top of the page: a rupee coin follows the finger, then spins while reloading. */
export default function PullToRefresh({ onRefresh }: { onRefresh: () => unknown }) {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh

  useEffect(() => {
    let start: { x: number; y: number } | null = null
    let dist = 0
    let loading = false
    const down = (e: TouchEvent) => {
      const t = e.touches[0]
      start = !loading && e.touches.length === 1 && window.scrollY <= 0 ? { x: t.clientX, y: t.clientY } : null
    }
    const move = (e: TouchEvent) => {
      if (!start) return
      const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y
      // Sideways drags belong to tab swipes and swipe rows.
      if (!dist && Math.abs(dx) > Math.abs(dy)) { start = null; return }
      const next = Math.max(0, Math.min(dy * 0.5, 110))
      if (dist < TRIGGER && next >= TRIGGER) haptic(12)
      dist = next
      setPull(next)
    }
    const up = async () => {
      const go = dist >= TRIGGER
      start = null; dist = 0
      if (!go) return setPull(0)
      loading = true; setBusy(true); setPull(TRIGGER)
      // Keep the coin up long enough to be seen on a fast connection.
      try { await Promise.all([refresh.current(), new Promise((r) => setTimeout(r, 700))]) }
      finally { loading = false; setBusy(false); setPull(0) }
    }
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    return () => {
      window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', up)
    }
  }, [])

  return createPortal(
    <motion.div aria-hidden={!busy} className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center"
      initial={false} animate={{ y: pull ? pull - 24 : -56, opacity: pull ? 1 : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 36 }}>
      <motion.span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ffcc00] text-lg font-bold text-[#7a5600] shadow-lg"
        animate={{ rotateY: busy ? [0, 360] : pull * 4 }} transition={busy ? { repeat: Infinity, duration: 0.7, ease: 'linear' } : { duration: 0 }}>₹</motion.span>
    </motion.div>,
    document.body,
  )
}
