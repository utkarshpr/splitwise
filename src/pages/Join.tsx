import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Logo, burst } from '../components/ui'

type Preview = { id: string; name: string; currency: string; member_count: number }

/** Landing page for share links: /join/<code>. Works for anyone, no install, no account needed (guest by name). */
export default function Join() {
  const { code } = useParams()
  const nav = useNavigate()
  const { session, profile, loading, refreshProfile } = useAuth()
  const [preview, setPreview] = useState<Preview | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.rpc('group_preview', { code }).then(({ data }) => setPreview(data?.[0] ?? null))
  }, [code])

  const join = async () => {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('join_group', { code })
    setBusy(false)
    if (error) return setErr(error.message)
    burst()
    nav(`/g/${data}`, { replace: true })
  }

  const guest = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.auth.signInAnonymously({ options: { data: { name } } })
    if (error) { setBusy(false); return setErr(error.message + ' (enable "Anonymous sign-ins" in Supabase Auth settings)') }
    await supabase.from('profiles').update({ name }).eq('id', data.user!.id)
    await refreshProfile()
    await join()
  }

  if (loading || preview === undefined) return <div className="p-8 text-center text-slate-500">Loading…</div>
  if (!preview) return <div className="p-8 text-center text-slate-600">This invite link is invalid or was reset by the admin.</div>

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <div className="rise overflow-hidden rounded-[2rem] bg-white shadow-2xl shadow-slate-900/10 ring-1 ring-slate-900/5">
        <div className="hero-anim bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 px-6 pb-8 pt-8 text-center text-white">
          <Logo size={56} float />
          <p className="mt-4 text-sm text-white/80">You're invited to join</p>
          <h1 className="text-3xl font-extrabold tracking-tight">{preview.name}</h1>
          <p className="mt-1 text-sm text-white/80">{preview.member_count} member{preview.member_count === 1 ? '' : 's'} · {preview.currency}</p>
        </div>
        <div className="space-y-3 p-6">
          {session ? (
            <button className="btn w-full" onClick={join} disabled={busy}>Join as {profile?.name ?? 'me'}</button>
          ) : (
            <>
              <form onSubmit={guest} className="space-y-3">
                <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required />
                <button className="btn w-full" disabled={busy}>Join as guest</button>
              </form>
              <Link to="/login" state={{ from: `/join/${code}` }} className="block text-center text-sm text-slate-500">
                Already have an account? <span className="font-semibold text-emerald-600">Sign in</span>
              </Link>
            </>
          )}
          {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        </div>
      </div>
    </div>
  )
}
