import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import type { Group } from '../lib/types'

export default function Groups() {
  const { profile } = useAuth()
  const [groups, setGroups] = useState<Group[]>([])
  const [name, setName] = useState('')
  const [err, setErr] = useState('')

  const load = async () => {
    const { data } = await supabase.from('groups').select('*').order('created_at', { ascending: false })
    setGroups(data ?? [])
  }
  useEffect(() => { load() }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const { error } = await supabase.from('groups').insert({ name: name.trim() })
    if (error) return setErr(error.message)
    setName(''); load()
  }

  return (
    <div className="mx-auto max-w-lg p-4">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">SplitIt</h1>
        <div className="flex items-center gap-3 text-sm text-slate-500">
          {profile?.name}
          <button onClick={() => supabase.auth.signOut()} className="underline">Sign out</button>
        </div>
      </header>
      <form onSubmit={create} className="card mb-4 flex gap-2">
        <input className="input" placeholder="New group (e.g. Goa trip)" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn">Create</button>
      </form>
      {err && <p className="mb-2 text-sm text-rose-600">{err}</p>}
      <div className="space-y-2">
        {groups.map((g) => (
          <Link key={g.id} to={`/g/${g.id}`} className="card block">
            <div className="font-semibold">{g.name}</div>
            <div className="text-xs text-slate-500">{g.created_by === profile?.id ? 'You are admin' : 'Member'} · {g.currency}</div>
          </Link>
        ))}
        {!groups.length && <p className="py-8 text-center text-slate-500">No groups yet. Create one above, then share its link.</p>}
      </div>
    </div>
  )
}
