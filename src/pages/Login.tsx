import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Logo } from '../components/ui'
import { siteUrl } from '../lib/site'
import Redirect from '../components/Redirect'
import PasswordInput from '../components/PasswordInput'

export default function Login() {
  const { session } = useAuth()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const forgot = async () => {
    if (!email) return setErr('Type your email above first')
    setErr('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/reset` })
    setErr(error ? error.message : 'If that email has an account, a reset link is on its way.')
  }

  if (session) return <Redirect to={from} replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const res = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { name } } })
    setBusy(false)
    if (res.error) return setErr(res.error.message)
    if (mode === 'up' && !res.data.session) return setErr('Check your email to confirm, then sign in. (Tip: turn off "Confirm email" in Supabase for personal use.)')
    nav(from, { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <div className="rise mb-8 text-center">
        <Logo size={72} />
        <h1 className="mt-5 text-[40px] font-bold tracking-[-0.02em]">Split<span className="accent">It</span></h1>
        <p className="mt-1 text-slate-500">Shared expenses, beautifully simple.</p>
      </div>
      <form onSubmit={submit} className="card rise space-y-3 !p-5" style={{ animationDelay: '.08s' }}>
        <h2 className="text-lg font-bold">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h2>
        {mode === 'up' && <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required />}
        <input className="input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <PasswordInput placeholder="Password (min 6)" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
        {mode === 'in' && <button type="button" className="accent block w-full text-right text-sm" onClick={forgot}>Forgot password?</button>}
        {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
        <button type="button" className="w-full pt-1 text-sm text-slate-500" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'New here? ' : 'Have an account? '}<span className="accent font-bold">{mode === 'in' ? 'Create account' : 'Sign in'}</span>
        </button>
      </form>
    </div>
  )
}
