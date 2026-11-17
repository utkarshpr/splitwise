import { useEffect, type ReactElement } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { configured } from './lib/supabase'
import { flushQueue } from './lib/queue'
import Login from './pages/Login'
import Join from './pages/Join'
import Groups from './pages/Groups'
import GroupPage from './pages/GroupPage'
import AddExpense from './pages/AddExpense'

function RequireAuth({ children }: { children: ReactElement }) {
  const { session, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="p-8 text-center text-slate-500">Loading…</div>
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  return children
}

export default function App() {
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
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/" element={<RequireAuth><Groups /></RequireAuth>} />
      <Route path="/g/:id" element={<RequireAuth><GroupPage /></RequireAuth>} />
      <Route path="/g/:id/add" element={<RequireAuth><AddExpense /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
