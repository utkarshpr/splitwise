import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { SkinGrid, ModeSwitch } from '../components/ThemeSheet'
import { disableLock, enableLock, lockEnabled, lockSupported } from '../lib/lock'
import { enableNotifications, notifSupported } from '../lib/push'
import { parseSplitwise } from '../lib/splitwiseCsv'
import { distribute } from '../lib/money'
import { Avatar, Ico, burst, toast } from '../components/ui'
import PasswordInput from '../components/PasswordInput'
import { insertExpense, type NewExpense } from '../lib/queue'
import { localDate } from '../lib/date'
import type { Expense, Group, Settlement } from '../lib/types'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rise">
      <h2 className="label mb-2 px-1">{title}</h2>
      <div className="card space-y-3">{children}</div>
    </section>
  )
}

export default function Settings() {
  const { profile, session, refreshProfile } = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState(profile?.name ?? '')
  const [upi, setUpi] = useState('')
  const [locked, setLocked] = useState(lockEnabled())
  const [groups, setGroups] = useState<Group[]>([])
  const [importGroup, setImportGroup] = useState('')
  const [busy, setBusy] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [email, setEmail] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('upi_id').eq('id', session!.user.id).single().then(({ data }) => setUpi(data?.upi_id ?? ''))
    supabase.from('groups').select('*').then(({ data }) => { setGroups(data ?? []); if (data?.[0]) setImportGroup(data[0].id) })
  }, [session])
  useEffect(() => { if (profile) setName(profile.name) }, [profile])

  const saveProfile = async () => {
    const { error } = await supabase.from('profiles').update({ name: name.trim() || 'Friend', upi_id: upi.trim() || null }).eq('id', session!.user.id)
    if (error) toast(error.message); else { toast('Profile saved'); refreshProfile() }
  }

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy('password')
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setBusy('')
    if (error) return toast(error.message)
    setNewPassword(''); toast('Password changed')
  }

  // Guests have no email. Adding one keeps their groups and lets them sign in anywhere.
  const upgrade = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy('upgrade')
    const first = await supabase.auth.updateUser({ email })
    const second = first.error ? first : await supabase.auth.updateUser({ password: newPassword })
    setBusy('')
    if (second.error) return toast(first.error ? second.error.message : 'Check your email to confirm, then set a password here')
    setNewPassword(''); toast('Account saved')
  }

  const toggleLock = async () => {
    try {
      if (locked) { disableLock(); setLocked(false); toast('App lock off') }
      else { await enableLock(profile?.name ?? 'me'); setLocked(true); toast('App lock on 🔒') }
    } catch { toast('Could not set up the lock on this device') }
  }

  const backup = async () => {
    setBusy('backup')
    const out: unknown[] = []
    for (const g of groups) {
      const [m, e, s] = await Promise.all([
        supabase.from('group_members').select('role, profiles(id,name)').eq('group_id', g.id),
        supabase.from('splitit_expenses').select('*, expense_splits(*)').eq('group_id', g.id),
        supabase.from('settlements').select('*').eq('group_id', g.id),
      ])
      const failed = m.error ?? e.error ?? s.error
      if (failed) { setBusy(''); return toast(`Backup failed: ${failed.message}`) }
      out.push({ group: g, members: m.data, expenses: e.data, settlements: s.data })
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), groups: out }, null, 2)], { type: 'application/json' }))
    a.download = `splitit-backup-${localDate()}.json`; a.click()
    setBusy(''); toast('Backup downloaded')
  }

  // Adds what is missing from a backup file. It never overwrites or removes anything.
  const restoreBackup = async (file: File) => {
    setBusy('restore')
    try {
      const data = JSON.parse(await file.text()) as { groups?: { group: Group; expenses: Expense[]; settlements: Settlement[] }[] }
      if (!Array.isArray(data.groups)) throw new Error('That is not a SplitIt backup file')
      const me = session!.user.id
      let added = 0, failed = 0, skipped = 0
      for (const g of data.groups) {
        if (!groups.some((x) => x.id === g.group.id)) { skipped++; continue }
        const [e, s] = await Promise.all([
          supabase.from('splitit_expenses').select('id').eq('group_id', g.group.id),
          supabase.from('settlements').select('id').eq('group_id', g.group.id),
        ])
        if (e.error ?? s.error) throw new Error((e.error ?? s.error)!.message)
        const have = new Set([...(e.data ?? []), ...(s.data ?? [])].map((x) => x.id))
        for (const { expense_splits, ...row } of g.expenses ?? []) {
          if (have.has(row.id)) continue
          const ins = await supabase.from('splitit_expenses').insert({ ...row, created_by: me })
          if (ins.error) { failed++; continue }
          const sp = await supabase.from('expense_splits').insert(expense_splits)
          if (sp.error) { await supabase.from('splitit_expenses').delete().eq('id', row.id); failed++ } else added++
        }
        for (const row of g.settlements ?? []) {
          if (have.has(row.id)) continue
          const ins = await supabase.from('settlements').insert({ ...row, created_by: me })
          if (ins.error) failed++; else added++
        }
      }
      toast(`Restored ${added} item(s)${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} group(s) not found` : ''}`)
    } catch (e) { toast(e instanceof Error ? e.message : 'Restore failed') }
    setBusy('')
  }

  const importCsv = async (file: File) => {
    if (!importGroup) return toast('Create a group first')
    setBusy('import')
    try {
      const { people, expenses, payments } = parseSplitwise(await file.text())
      const { data: ms } = await supabase.from('group_members').select('user_id, profiles(name)').eq('group_id', importGroup)
      const byName: Record<string, string> = {}
      ;(ms ?? []).forEach((m) => { const p = m.profiles as unknown as { name: string }; byName[p.name.toLowerCase()] = m.user_id })
      for (const p of people) {
        if (byName[p.toLowerCase()]) continue
        const { data, error } = await supabase.rpc('add_ghost_member', { gid: importGroup, nm: p })
        if (error) throw error
        byName[p.toLowerCase()] = data as string
      }
      const id = (p: string) => byName[p.toLowerCase()]
      let n = 0
      for (const ex of expenses) {
        const row = {
          group_id: importGroup, description: ex.description, amount: ex.amount, paid_by: id(ex.payer),
          category: ['food', 'groceries', 'rent', 'travel', 'fuel', 'shopping', 'entertainment', 'bills', 'health'].includes(ex.category) ? ex.category : 'general',
          expense_date: ex.date || localDate(),
        }
        const split = distribute(ex.amount, Object.fromEntries(Object.entries(ex.shares).map(([p, v]) => [id(p), v])))
        await insertExpense({ ...row, splits: Object.entries(split).map(([user_id, amount]) => ({ user_id, amount })) } as NewExpense)
        n++
      }
      for (const p of payments) {
        await supabase.from('settlements').insert({ group_id: importGroup, from_user: id(p.from), to_user: id(p.to), amount: p.amount, settled_on: p.date || localDate() })
      }
      burst(); toast(`Imported ${n} expenses, ${payments.length} payments`)
    } catch (e) { toast(e instanceof Error ? e.message : 'Import failed') }
    setBusy('')
  }

  return (
    <div className="mx-auto max-w-lg space-y-5 px-4 pb-16 pt-4">
      <div className="flex items-center gap-3">
        <Link to="/" className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-900/5" aria-label="Back"><Ico n="back" /></Link>
        <h1 className="text-xl font-extrabold tracking-tight">Settings</h1>
      </div>

      <Section title="Profile">
        <div className="flex items-center gap-3"><Avatar name={name || '?'} size={52} /><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></div>
        <input className="input" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="Your UPI ID (e.g. name@okhdfc) — friends can pay you" />
        <button className="btn w-full" onClick={saveProfile}>Save profile</button>
      </Section>

      {session!.user.email && (
        <Section title="Change password">
          <form onSubmit={changePassword} className="space-y-3">
            <PasswordInput placeholder="New password (min 6)" autoComplete="new-password" minLength={6} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <button className="btn w-full" disabled={busy === 'password'}>{busy === 'password' ? 'Saving…' : 'Change password'}</button>
          </form>
        </Section>
      )}

      {!session!.user.email && (
        <Section title="Save your account">
          <p className="text-sm text-slate-500">You joined as a guest. Add an email and password so you don't lose your groups if you change phone or clear the browser.</p>
          <form onSubmit={upgrade} className="space-y-3">
            <input className="input" type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <PasswordInput placeholder="Password (min 6)" autoComplete="new-password" minLength={6} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            <button className="btn w-full" disabled={busy === 'upgrade'}>{busy === 'upgrade' ? 'Saving…' : 'Save account'}</button>
          </form>
        </Section>
      )}

      <Section title="Appearance">
        <SkinGrid />
        <ModeSwitch />
      </Section>

      <Section title="Security & alerts">
        {lockSupported() && (
          <button className="btn-ghost w-full justify-between" onClick={toggleLock}><span className="flex items-center gap-2"><Ico n="lock" size={18} /> App lock</span><b className={locked ? 'text-emerald-600' : 'text-slate-400'}>{locked ? 'On' : 'Off'}</b></button>
        )}
        {notifSupported() && <button className="btn-ghost w-full justify-between" onClick={async () => toast(await enableNotifications())}><span className="flex items-center gap-2"><Ico n="bell" size={18} /> Enable notifications</span><span className="text-slate-400">{Notification.permission === 'granted' ? 'On' : 'Tap'}</span></button>}
        {!notifSupported() && <p className="px-1 text-sm text-slate-500">Notifications aren't available here. Use SplitIt added to your Home Screen from Safari.</p>}
      </Section>

      <Section title="Your data">
        <button className="btn-ghost w-full" disabled={busy === 'backup'} onClick={backup}><Ico n="download" size={18} /> Download full backup (JSON)</button>
        <label className="btn-ghost w-full cursor-pointer">{busy === 'restore' ? 'Restoring…' : 'Restore from backup'}<input type="file" accept=".json,application/json" className="hidden" disabled={busy === 'restore'} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restoreBackup(f) }} /></label>
        <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
          <p className="text-sm font-semibold">Import from Splitwise</p>
          <p className="text-xs text-slate-500">Export your group as CSV from Splitwise (web → group → Export). Missing people are added as name-only friends.</p>
          <select className="input" value={importGroup} onChange={(e) => setImportGroup(e.target.value)}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <label className="btn-ghost w-full cursor-pointer">{busy === 'import' ? 'Importing…' : 'Choose CSV file'}<input type="file" accept=".csv,text/csv" className="hidden" disabled={busy === 'import'} onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} /></label>
        </div>
      </Section>

      <button className="btn-ghost w-full !text-rose-500 !shadow-[inset_0_0_0_1px_var(--error)]" onClick={async () => {
        if (!session!.user.email && !confirm('You are a guest. After signing out you cannot get back into this account. Sign out?')) return
        await supabase.auth.signOut(); nav('/login')
      }}>Sign out</button>
    </div>
  )
}
