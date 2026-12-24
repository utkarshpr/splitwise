import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { toast } from '../components/ui'
import PasswordInput from '../components/PasswordInput'

/** Where the password-reset email lands. Supabase signs the person in from the link. */
export default function Reset() {
  const { session, loading } = useAuth()
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return toast(error.message)
    toast('Password changed'); nav('/', { replace: true })
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Loading…</div>
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      {session ? (
        <form onSubmit={save} className="card space-y-3 !p-5">
          <h1 className="text-lg font-bold">Set a new password</h1>
          <PasswordInput placeholder="New password (min 6)" autoComplete="new-password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn w-full" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        </form>
      ) : (
        <div className="card text-center">
          <p>This reset link has expired or was already used.</p>
          <Link to="/login" className="accent mt-3 block font-bold">Back to sign in</Link>
        </div>
      )}
    </div>
  )
}
