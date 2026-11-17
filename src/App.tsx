import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ToastHost } from './components/ui'
import { useAuth } from './lib/auth'
import { configured } from './lib/supabase'
import { flushQueue } from './lib/queue'
import Login from './pages/Login'
import Join from './pages/Join'
import Groups from './pages/Groups'
import GroupPage from './pages/GroupPage'
import AddExpense from './pages/AddExpense'
import Settings from './pages/Settings'
import LockScreen from './components/LockScreen'
import { lockEnabled } from './lib/lock'

function RequireAuth({ children }: { children: ReactElement }) {
  const { session, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-8 text-center text-slate-500">Loading…</div>
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  return children
}

function Page({ children }: { children: ReactElement }) {
  return (
    <motion.div initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.22, ease: 'easeOut' }}>
      {children}
    </motion.div>
  )
}

export default function App() {
  const location = useLocation()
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
      {locked && session && <LockScreen onUnlock={() => setLocked(false)} />}
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route path="/login" element={<Page><Login /></Page>} />
          <Route path="/join/:code" element={<Page><Join /></Page>} />
          <Route path="/" element={<RequireAuth><Page><Groups /></Page></RequireAuth>} />
          <Route path="/g/:id" element={<RequireAuth><Page><GroupPage /></Page></RequireAuth>} />
          <Route path="/g/:id/add" element={<RequireAuth><Page><AddExpense /></Page></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><Page><Settings /></Page></RequireAuth>} />
          <Route path="/g/:id/edit/:eid" element={<RequireAuth><Page><AddExpense /></Page></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AnimatePresence>
    </>
  )
}
