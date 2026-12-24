import type { Activity } from './types'
import { fmt } from './money'

export function describe(a: Activity, name: (id?: string | null) => string, cur: string): { icon: string; text: string } {
  const who = name(a.actor)
  const m = (a.meta ?? {}) as Record<string, string | number>
  const amt = typeof m.amount === 'number' ? fmt(m.amount, cur) : ''
  switch (a.action) {
    case 'expense_added': return { icon: '🧾', text: `${who} added “${a.summary}” · ${amt}` }
    case 'expense_edited': return { icon: '✏️', text: `${who} edited “${a.summary}”${m.old_amount !== m.amount ? ` · ${fmt(Number(m.old_amount), cur)} → ${amt}` : ''}` }
    case 'expense_deleted': return { icon: '🗑️', text: `${who} deleted “${a.summary}” · ${amt}` }
    case 'settled': return { icon: '💸', text: `${name(m.from as string)} paid ${name(m.to as string)} · ${amt}` }
    case 'settlement_removed': return { icon: '↩️', text: `${who} removed a payment from ${name(m.from as string)} to ${name(m.to as string)} · ${amt}` }
    case 'member_joined': return { icon: '👋', text: `${name(m.user as string)} joined the group` }
    case 'commented': return { icon: '💬', text: `${who} commented on “${a.summary}”: ${m.body}` }
    default: return { icon: '•', text: a.summary }
  }
}
