import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { motion } from 'motion/react'
import { Avatar, Logo, Skeleton, burst, toast } from '../components/ui'
import type { Group } from '../lib/types'

const GRADS = [
  'from-emerald-400 to-teal-500', 'from-indigo-400 to-purple-500', 'from-amber-400 to-rose-500',
  'from-sky-400 to-indigo-500', 'from-pink-400 to-rose-500', 'from-lime-400 to-emerald-500',
]

export default function Groups() {
  const { profile } = useAuth()
  const nav = useNavigate()
  const [groups, setGroups] = useState<Group[]>([])
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)

  const load = async () => {
    const { data } = await supabase.from('groups').select('*').order('created_at', { ascending: false })
    setGroups(data ?? []); setLoaded(true)
  }
  useEffect(() => {
    load()
    // PWA home-screen shortcut: "Add expense" jumps straight to the last group
    const last = localStorage.getItem('lastGroup')
    if (new URLSearchParams(location.search).get('add') && last) nav(`/g/${last}/add`, { replace: true })
  }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const { error } = await supabase.from('groups').insert({ name: name.trim() })
    if (error) return setErr(error.message)
    setName(''); burst(); toast('Group created ✨'); load()
  }

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="mx-auto max-w-lg px-4 pb-10 pt-5">
      <header className="rise mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Logo size={40} float />
          <div>
            <p className="text-xs text-slate-500">{greet}</p>
            <h1 className="text-xl font-extrabold leading-tight tracking-tight">{profile?.name ?? 'there'}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/settings" aria-label="Settings" className="flex items-center gap-2">
            {profile && <Avatar name={profile.name} size={38} />}
            <span className="text-xl text-slate-400">⚙︎</span>
          </Link>
        </div>
      </header>

      <form onSubmit={create} className="rise card mb-6 flex gap-2 !p-2" style={{ animationDelay: '.05s' }}>
        <input className="!bg-transparent !ring-0 input" placeholder="Start a new group…  e.g. Goa trip" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn !px-5">Create</button>
      </form>
      {err && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">{err}</p>}

      <h2 className="mb-3 px-1 text-sm font-semibold uppercase tracking-wider text-slate-400">Your groups</h2>
      <div className="space-y-3">
        {!loaded && [0, 1, 2].map((i) => <Skeleton key={i} className="h-[88px]" />)}
        {groups.map((g, i) => (
          <motion.div key={g.id} initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.08 + i * 0.06 }} whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }}>
            <Link to={`/g/${g.id}`} className="card flex items-center gap-4">
              <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${GRADS[i % GRADS.length]} text-2xl font-extrabold text-white shadow-lg shadow-slate-900/10`}>
                {g.name[0]?.toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[17px] font-bold">{g.name}</div>
                <div className="text-sm text-slate-500">{g.created_by === profile?.id ? 'Admin' : 'Member'} · {g.currency}</div>
              </div>
              <span className="text-xl text-slate-300">›</span>
            </Link>
          </motion.div>
        ))}
        {loaded && !groups.length && (
          <div className="card py-12 text-center">
            <div className="text-4xl">🧾</div>
            <p className="mt-3 font-semibold">No groups yet</p>
            <p className="text-sm text-slate-500">Create one above, then share its link with friends.</p>
          </div>
        )}
      </div>
    </div>
  )
}
