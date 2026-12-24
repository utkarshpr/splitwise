import type { Expense, Settlement } from './types'

export const fmt = (n: number, cur = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(n)

const toPaise = (n: number) => Math.round(n * 100)
const fromPaise = (p: number) => p / 100

/** Distribute `total` by integer weights; remainder paise go to the first entries so sum is exact. */
export function distribute(total: number, weights: Record<string, number>): Record<string, number> {
  const ids = Object.keys(weights)
  const sumW = ids.reduce((s, id) => s + weights[id], 0)
  const out: Record<string, number> = {}
  if (!ids.length || sumW <= 0) return out
  const tp = toPaise(total)
  let used = 0
  for (const id of ids) {
    const p = Math.floor((tp * weights[id]) / sumW)
    out[id] = p
    used += p
  }
  let rem = tp - used
  for (let i = 0; rem > 0; i = (i + 1) % ids.length, rem--) out[ids[i]]++
  for (const id of ids) out[id] = fromPaise(out[id])
  return out
}

/** net[user] > 0 means the group owes them; < 0 means they owe the group. */
export function netBalances(expenses: Expense[], settlements: Settlement[], userIds: string[]) {
  const net: Record<string, number> = Object.fromEntries(userIds.map((u) => [u, 0]))
  const add = (u: string, p: number) => { net[u] = (net[u] ?? 0) + p }
  for (const e of expenses) {
    add(e.paid_by, toPaise(e.amount))
    for (const s of e.expense_splits) add(s.user_id, -toPaise(s.amount))
  }
  for (const s of settlements) {
    if (s.confirmed === false) continue
    add(s.from_user, toPaise(s.amount))
    add(s.to_user, -toPaise(s.amount))
  }
  return Object.fromEntries(Object.entries(net).map(([k, v]) => [k, fromPaise(v)]))
}

/** Minimal-ish set of payments that settle everyone (greedy). */
export function simplify(net: Record<string, number>) {
  const cr = Object.entries(net).map(([id, v]) => ({ id, v: toPaise(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const db = Object.entries(net).map(([id, v]) => ({ id, v: -toPaise(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const out: { from: string; to: string; amount: number }[] = []
  let i = 0, j = 0
  while (i < db.length && j < cr.length) {
    const p = Math.min(db[i].v, cr[j].v)
    if (p > 0) out.push({ from: db[i].id, to: cr[j].id, amount: fromPaise(p) })
    db[i].v -= p; cr[j].v -= p
    if (db[i].v === 0) i++
    if (cr[j].v === 0) j++
  }
  return out
}

export async function convertToInr(amount: number, from: string): Promise<number> {
  if (from === 'INR') return amount
  const r = await fetch(`https://api.frankfurter.app/latest?amount=${amount}&from=${from}&to=INR`)
  if (!r.ok) throw new Error('Could not fetch exchange rate')
  const j = await r.json()
  return Math.round(j.rates.INR * 100) / 100
}

/** UPI deep link — opens GPay / PhonePe / Paytm with everything filled in. */
export const upiLink = (vpa: string, name: string, amount: number, note: string) =>
  `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`

/** Convert between any two currencies using free frankfurter.app rates. */
export async function convert(amount: number, from: string, to: string): Promise<{ value: number; rate: number }> {
  if (from === to) return { value: amount, rate: 1 }
  const r = await fetch(`https://api.frankfurter.app/latest?from=${from}&to=${to}`)
  if (!r.ok) throw new Error('Could not fetch exchange rate')
  const rate = (await r.json()).rates[to] as number
  return { value: Math.round(amount * rate * 100) / 100, rate }
}
