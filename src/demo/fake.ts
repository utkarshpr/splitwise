// Preview-only in-memory Supabase stand-in (used by vite.demo.config.ts). Never part of the real build.
type Row = Record<string, any>
const uid = () => crypto.randomUUID()
const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
const ts = (n: number) => new Date(Date.now() - n * 864e5).toISOString()
export const ME = 'u-me'

const db: Record<string, Row[]> = {
  profiles: [
    { id: ME, name: 'Utkarsh', upi_id: 'utkarsh@okhdfc', is_ghost: false },
    { id: 'u-rahul', name: 'Rahul', upi_id: 'rahul@okaxis', is_ghost: false },
    { id: 'u-priya', name: 'Priya', upi_id: null, is_ghost: false },
    { id: 'u-amit', name: 'Amit', upi_id: null, is_ghost: true },
  ],
  groups: [
    { id: 'g1', name: 'Goa Trip 🌴', currency: 'INR', created_by: ME, invite_code: 'abc123', budget_monthly: 40000, created_at: ts(20) },
    { id: 'g2', name: 'Flat 402', currency: 'INR', created_by: 'u-rahul', invite_code: 'xyz789', budget_monthly: null, created_at: ts(40) },
  ],
  group_members: [
    { group_id: 'g1', user_id: ME, role: 'admin' }, { group_id: 'g1', user_id: 'u-rahul', role: 'member' },
    { group_id: 'g1', user_id: 'u-priya', role: 'member' }, { group_id: 'g1', user_id: 'u-amit', role: 'member' },
    { group_id: 'g2', user_id: ME, role: 'member' }, { group_id: 'g2', user_id: 'u-rahul', role: 'admin' },
  ],
  splitit_expenses: [], expense_splits: [], settlements: [], comments: [], reactions: [], activity: [], deleted_expenses: [],
}
const all = ['u-me', 'u-rahul', 'u-priya', 'u-amit']
const add = (desc: string, amount: number, paid: string, cat: string, ago: number, who = all, extra: Row = {}) => {
  const id = uid()
  db.splitit_expenses.push({ id, group_id: 'g1', description: desc, amount, paid_by: paid, category: cat, expense_date: day(ago), notes: null, receipt_path: null, recurring: null, next_due: null, created_by: paid, items: null, original_amount: null, original_currency: null, fx_rate: null, updated_at: null, created_at: ts(ago), ...extra })
  const each = Math.round((amount / who.length) * 100) / 100
  who.forEach((u) => db.expense_splits.push({ expense_id: id, user_id: u, amount: each }))
  db.activity.push({ id: uid(), group_id: 'g1', actor: paid, action: 'expense_added', summary: desc, meta: { amount }, created_at: ts(ago) })
  return id
}
add('Beach shack dinner', 3200, ME, 'food', 1)
add('Scooter rental', 1800, 'u-rahul', 'travel', 2, all, { notes: '3 days, helmets included' })
const e3 = add('Villa booking', 24000, 'u-priya', 'rent', 4, all, { recurring: null })
add('Petrol', 900, ME, 'fuel', 5, ['u-me', 'u-rahul'])
add('Sunburn tickets', 6400, 'u-amit', 'entertainment', 8)
add('Groceries', 1450, 'u-rahul', 'groceries', 10, ['u-me', 'u-rahul', 'u-priya'])
add('Airport cab', 1100, 'u-priya', 'travel', 18, all, { original_amount: 13.2, original_currency: 'USD', fx_rate: 83.33 })
db.settlements.push({ id: uid(), group_id: 'g1', from_user: 'u-rahul', to_user: ME, amount: 1500, note: null, settled_on: day(3), created_by: 'u-rahul', created_at: ts(3) })
db.activity.push({ id: uid(), group_id: 'g1', actor: 'u-rahul', action: 'settled', summary: 'Payment recorded', meta: { amount: 1500, from: 'u-rahul', to: ME }, created_at: ts(3) })
db.comments.push({ id: uid(), expense_id: e3, user_id: 'u-priya', body: 'Paid the advance already 🙏', created_at: ts(3) }, { id: uid(), expense_id: e3, user_id: ME, body: 'Thanks! Will settle tonight', created_at: ts(3) })
db.reactions.push({ expense_id: e3, user_id: ME, emoji: '👍' }, { expense_id: e3, user_id: 'u-rahul', emoji: '👍' }, { expense_id: e3, user_id: 'u-priya', emoji: '❤️' })

class Q implements PromiseLike<any> {
  f: ((r: Row) => boolean)[] = []; ord: [string, boolean][] = []; lim = 0; mode = 'select'; pay: any; one = false; maybe = false; cols = '*'; ret = false
  constructor(public t: string) {}
  select(c = '*') { this.cols = c; if (this.mode !== 'select') this.ret = true; return this }
  insert(p: any) { this.mode = 'insert'; this.pay = p; return this }
  update(p: any) { this.mode = 'update'; this.pay = p; return this }
  upsert(p: any) { this.mode = 'insert'; this.pay = p; return this }
  delete() { this.mode = 'delete'; return this }
  eq(c: string, v: any) { this.f.push((r) => r[c] === v); return this }
  neq(c: string, v: any) { this.f.push((r) => r[c] !== v); return this }
  in(c: string, v: any[]) { this.f.push((r) => v.includes(r[c])); return this }
  order(c: string, o?: { ascending?: boolean }) { this.ord.push([c, o?.ascending !== false]); return this }
  limit(n: number) { this.lim = n; return this }
  single() { this.one = true; return this }
  maybeSingle() { this.one = true; this.maybe = true; return this }
  embed(r: Row) {
    const o = { ...r }
    if (this.cols.includes('profiles(')) o.profiles = db.profiles.find((p) => p.id === (r.user_id ?? r.id))
    if (this.cols.includes('expense_splits(')) o.expense_splits = db.expense_splits.filter((s) => s.expense_id === r.id)
    return o
  }
  run() {
    const rows = db[this.t] ?? []
    if (this.mode === 'insert') {
      const list = (Array.isArray(this.pay) ? this.pay : [this.pay]).map((p: Row) => ({ id: uid(), created_at: new Date().toISOString(), created_by: ME, user_id: ME, ...p }))
      if (this.t === 'groups') list.forEach((g: Row) => { g.invite_code = uid().slice(0, 8); g.currency ??= 'INR'; g.budget_monthly = null; db.group_members.push({ group_id: g.id, user_id: ME, role: 'admin' }) })
      rows.push(...list)
      const out = list.map((r: Row) => this.embed(r))
      return { data: this.ret ? (this.one ? out[0] : out) : null, error: null }
    }
    let m = rows.filter((r) => this.f.every((fn) => fn(r)))
    if (this.mode === 'update') { m.forEach((r) => Object.assign(r, this.pay)); return { data: null, error: null } }
    if (this.mode === 'delete') { db[this.t] = rows.filter((r) => !m.includes(r)); return { data: this.ret ? m : null, error: null } }
    for (const [c, asc] of [...this.ord].reverse()) m = [...m].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1))
    if (this.lim) m = m.slice(0, this.lim)
    const out = m.map((r) => this.embed(r))
    if (this.one) return out[0] || this.maybe ? { data: out[0] ?? null, error: null } : { data: null, error: { message: 'not found' } }
    return { data: out, error: null }
  }
  then<T1 = any, T2 = never>(res?: ((v: any) => T1 | PromiseLike<T1>) | null, rej?: ((e: any) => T2 | PromiseLike<T2>) | null) {
    return Promise.resolve(this.run()).then(res, rej)
  }
}

const channel: any = { on() { return channel }, subscribe() { return channel } }
const session = { user: { id: ME, email: 'demo@splitit.app' } }
export const configured = true
export const supabase: any = {
  from: (t: string) => new Q(t),
  rpc: async (fn: string, a: any) => {
    if (fn === 'group_preview') { const g = db.groups.find((x) => x.invite_code === a.code); return { data: g ? [{ ...g, member_count: 4 }] : [], error: null } }
    if (fn === 'group_ghosts') { const g = db.groups.find((x) => x.invite_code === a.code); return { data: db.group_members.filter((m) => m.group_id === g?.id).map((m) => db.profiles.find((p) => p.id === m.user_id)!).filter((p) => p.is_ghost), error: null } }
    if (fn === 'save_expense') return { data: null, error: { code: 'PGRST202', message: 'demo' } }
    if (fn === 'set_archived') { const m = db.group_members.find((x) => x.group_id === a.gid && x.user_id === ME); if (m) m.archived = a.hide; return { error: null } }
    if (fn === 'join_group') return { data: db.groups.find((x) => x.invite_code === a.code)?.id, error: null }
    if (fn === 'add_ghost_member') { const id = uid(); db.profiles.push({ id, name: a.nm, is_ghost: true }); db.group_members.push({ group_id: a.gid, user_id: id, role: 'member' }); return { data: id, error: null } }
    if (fn === 'set_member_role') { const m = db.group_members.find((x) => x.group_id === a.gid && x.user_id === a.uid); if (m) m.role = a.new_role; return { error: null } }
    return { data: null, error: null }
  },
  channel: () => channel, removeChannel() {},
  auth: {
    getSession: async () => ({ data: { session: localStorage.getItem("signedout") ? null : session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({}), resetPasswordForEmail: async () => ({ error: null }), updateUser: async () => ({ data: {}, error: null }), signInWithPassword: async () => ({ data: {}, error: null }),
    signUp: async () => ({ data: { session }, error: null }), signInAnonymously: async () => ({ data: { user: session.user }, error: null }),
  },
  storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: { signedUrl: '#' } }) }) },
}

;{ const w = window as unknown as { rs: number }; w.rs = 0; const o = history.replaceState.bind(history); history.replaceState = (...a) => { w.rs++; const l = (w as unknown as { log: string[] }).log ||= []; l.push(Math.round(performance.now()) + " " + String(a[2]) + " divs=" + document.querySelectorAll(".overflow-x-clip > div").length); o(...a) } }
