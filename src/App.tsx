import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { CelebrateHost, ToastHost } from './components/ui'
import { useAuth } from './lib/auth'
import { configured } from './lib/supabase'
import { flushQueue } from './lib/queue'
import { SettleHost } from './components/SettleMoment'
import Login from './pages/Login'
import Join from './pages/Join'
import Reset from './pages/Reset'
import Friends from './pages/Friends'
import OfflineBar from './components/OfflineBar'
import Groups from './pages/Groups'
import GroupPage from './pages/GroupPage'
import AddExpense from './pages/AddExpense'
import Settings from './pages/Settings'
import Redirect from './components/Redirect'
import LockScreen from './components/LockScreen'
import { lockEnabled } from './lib/lock'

function RequireAuth({ children }: { children: ReactElement }) {
  const { session, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-8 text-center text-slate-500">Loading…</div>
  if (!session) return <Redirect to="/login" state={{ from: loc.pathname }} replace />
  return children
}

const Page = ({ children }: { children: ReactElement }) => children

/** Depth in the navigation stack: deeper = push (slide in from right), shallower = pop. */
const depthOf = (p: string) => (p === '/' || p.startsWith('/login') || p.startsWith('/join') ? 0 : p.startsWith('/settings') || p === '/friends' ? 1 : /^\/g\/[^/]+$/.test(p) ? 1 : 2)

const pageV = {
  enter: (d: number) => ({ x: d > 0 ? '100%' : '-28%', opacity: d > 0 ? 1 : 0.7, zIndex: d > 0 ? 2 : 1 }),
  center: { x: 0, opacity: 1, zIndex: 2, transition: { duration: 0.42, ease: [0.32, 0.72, 0, 1] as const } },
  exit: (d: number) => ({ x: d > 0 ? '-28%' : '100%', opacity: d > 0 ? 0.6 : 1, zIndex: d > 0 ? 1 : 2, transition: { duration: 0.42, ease: [0.32, 0.72, 0, 1] as const } }),
}

export default function App() {
  const location = useLocation()
  const depth = depthOf(location.pathname)
  const prevDepth = useRef(depth)
  const dirRef = useRef(1)
  if (prevDepth.current !== depth) { dirRef.current = depth > prevDepth.current ? 1 : -1; prevDepth.current = depth }
  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])
  const { session } = useAuth()
  const [locked, setLocked] = useState(lockEnabled())
  const hiddenAt = useRef(0)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (lockEnabled() && hiddenAt.current && Date.now() - hiddenAt.current > 30000) setLocked(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => {
    flushQueue()
    window.addEventListener('online', flushQueue)
    return () => window.removeEventListener('online', flushQueue)
  }, [])

  if (!configured)
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-bold">Supabase not configured</h1>
        <p className="mt-2 text-slate-600">
          Copy <code>.env.example</code> to <code>.env</code> and fill in <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
        </p>
      </div>
    )

  return (
    <>
      <ToastHost />
      <CelebrateHost />
      <SettleHost />
      <OfflineBar />
      {locked && session && <LockScreen onUnlock={() => setLocked(false)} />}
      <div className="overflow-x-clip">
      <AnimatePresence mode="popLayout" custom={dirRef.current} initial={false}>
        <motion.div key={location.pathname} custom={dirRef.current} variants={pageV} initial="enter" animate="center" exit="exit"
          className="relative min-h-screen bg-[var(--app-bg)] shadow-[-12px_0_32px_rgba(0,0,0,.06)]">
        <Routes location={location}>
          <Route path="/login" element={<Page><Login /></Page>} />
          <Route path="/friends" element={<RequireAuth><Page><Friends /></Page></RequireAuth>} />
          <Route path="/reset" element={<Page><Reset /></Page>} />
          <Route path="/join/:code" element={<Page><Join /></Page>} />
          <Route path="/" element={<RequireAuth><Page><Groups /></Page></RequireAuth>} />
          <Route path="/g/:id" element={<RequireAuth><Page><GroupPage /></Page></RequireAuth>} />
          <Route path="/g/:id/add" element={<RequireAuth><Page><AddExpense /></Page></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><Page><Settings /></Page></RequireAuth>} />
          <Route path="/g/:id/edit/:eid" element={<RequireAuth><Page><AddExpense /></Page></RequireAuth>} />
          <Route path="*" element={<Redirect to="/" replace />} />
        </Routes>
        </motion.div>
      </AnimatePresence>
      </div>
    </>
  )
}
