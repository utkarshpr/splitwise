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
  const [ghosts, setGhosts] = useState<{ id: string; name: string }[]>([])
  const [who, setWho] = useState('') // id of the name-only friend they say they are; '' = someone new
  const [member, setMember] = useState(false)

  useEffect(() => {
    supabase.rpc('group_preview', { code }).then(({ data }) => setPreview(data?.[0] ?? null))
    // Empty until join_picker.sql has been run, which leaves the plain join form.
    supabase.rpc('group_ghosts', { code }).then(({ data }) => setGhosts(data ?? []))
  }, [code])

  useEffect(() => {
    if (!session || !preview) return
    supabase.from('group_members').select('user_id').eq('group_id', preview.id).eq('user_id', session.user.id)
      .then(({ data }) => setMember(Boolean(data?.length)))
  }, [session, preview])

  const picked = ghosts.find((g) => g.id === who)

  const join = async () => {
    setBusy(true); setErr('')
    const { data, error } = picked && !member
      ? await supabase.rpc('join_group_as', { code, ghost: picked.id })
      : await supabase.rpc('join_group', { code })
    setBusy(false)
    if (error) return setErr(error.message)
    burst('Joined')
    nav(`/g/${data}`, { replace: true })
  }

  const guest = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const myName = picked?.name ?? name.trim()
    const { data, error } = await supabase.auth.signInAnonymously({ options: { data: { name: myName } } })
    if (error) { setBusy(false); return setErr(error.message + ' (enable "Anonymous sign-ins" in Supabase Auth settings)') }
    await supabase.from('profiles').update({ name: myName }).eq('id', data.user!.id)
    await refreshProfile()
    await join()
  }

  if (loading || preview === undefined) return <div className="p-8 text-center text-slate-500">Loading…</div>
  if (!preview) return <div className="p-8 text-center text-slate-600">This invite link is invalid or was reset by the admin.</div>

  const picker = ghosts.length > 0 && (
    <label className="block">
      <span className="mb-1 block text-sm text-slate-500">Already in this group? Pick your name</span>
      <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
        <option value="">No, I'm new here</option>
        {ghosts.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  )

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <div className="rise overflow-hidden rounded-xl bg-white ring-1 ring-[var(--border)]">
        <div className="px-6 pb-4 pt-8 text-center">
          <Logo size={56} />
          <p className="mt-4 text-[15px] text-slate-500">You're invited to join</p>
          <h1 className="text-[32px] font-bold tracking-[-0.02em]">{preview.name}</h1>
          <p className="mt-1 text-sm text-slate-500">{preview.member_count} member{preview.member_count === 1 ? '' : 's'} · {preview.currency}</p>
        </div>
        <div className="space-y-3 p-6">
          {session && member ? (
            <button className="btn w-full" onClick={() => nav(`/g/${preview.id}`, { replace: true })}>You're already in. Open group</button>
          ) : session ? (
            <>
              {picker}
              <button className="btn w-full" onClick={join} disabled={busy}>Join as {picked?.name ?? profile?.name ?? 'me'}</button>
            </>
          ) : (
            <>
              <form onSubmit={guest} className="space-y-3">
                {picker}
                {!picked && <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required />}
                <button className="btn w-full" disabled={busy}>{picked ? `Join as ${picked.name}` : 'Join as guest'}</button>
              </form>
              <Link to="/login" state={{ from: `/join/${code}` }} className="block text-center text-sm text-slate-500">
                Already have an account? <span className="accent font-bold">Sign in</span>
              </Link>
            </>
          )}
          {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}
        </div>
      </div>
    </div>
  )
}
