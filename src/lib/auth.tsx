import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile } from './types'
import { forgetOnUserChange, storedSession } from './offline'

type Ctx = { session: Session | null; profile: Profile | null; loading: boolean; refreshProfile: () => Promise<void> }
const AuthCtx = createContext<Ctx>({ session: null, profile: null, loading: true, refreshProfile: async () => {} })
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = async (uid: string | undefined) => {
    if (!uid) return setProfile(null)
    const { data } = await supabase.from('profiles').select('id,name').eq('id', uid).maybeSingle()
    setProfile(data)
  }

  useEffect(() => {
    // Offline, an expired sign-in cannot be refreshed: carry on with the one stored here.
    const orStored = (s: Session | null) => s ?? (navigator.onLine ? null : (storedSession() as Session | null))
    supabase.auth.getSession().then(({ data }) => {
      const s = orStored(data.session)
      setSession(s)
      loadProfile(s?.user.id).finally(() => setLoading(false))
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      const s = event === 'SIGNED_OUT' ? null : orStored(next)
      if (s || event === 'SIGNED_OUT') forgetOnUserChange(s?.user.id ?? null)
      setSession(s)
      loadProfile(s?.user.id)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <AuthCtx.Provider value={{ session, profile, loading, refreshProfile: () => loadProfile(session?.user.id) }}>
      {children}
    </AuthCtx.Provider>
  )
}
