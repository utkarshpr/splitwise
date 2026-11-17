import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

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
  if (!preview) return <div className="p-8 text-center">This invite link is invalid or was reset by the admin.</div>

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <div className="card space-y-4 text-center">
        <img src="/icon.svg" className="mx-auto h-14 w-14" alt="" />
        <div>
          <p className="text-sm text-slate-500">You're invited to join</p>
          <h1 className="text-2xl font-bold">{preview.name}</h1>
          <p className="text-sm text-slate-500">{preview.member_count} member{preview.member_count === 1 ? '' : 's'}</p>
        </div>
        {session ? (
          <button className="btn w-full" onClick={join} disabled={busy}>Join as {profile?.name ?? 'me'}</button>
        ) : (
          <>
            <form onSubmit={guest} className="space-y-2">
              <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required />
              <button className="btn w-full" disabled={busy}>Continue as guest</button>
            </form>
            <Link to="/login" state={{ from: `/join/${code}` }} className="block text-sm text-slate-500 underline">
              I already have an account
            </Link>
          </>
        )}
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
    </div>
  )
}
