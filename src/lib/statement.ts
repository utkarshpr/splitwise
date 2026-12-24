import { fmt } from './money'
import { toast } from '../components/ui'
import type { Expense, Settlement } from './types'

type Input = { group: string; cur: string; expenses: Expense[]; settlements: Settlement[]; names: Record<string, string>; plan: { from: string; to: string; amount: number }[] }

/** Text summary of the newest month with expenses. */
export function statement({ group, cur, expenses, settlements, names, plan }: Input) {
  const month = expenses.map((e) => e.expense_date.slice(0, 7)).sort().at(-1)!
  const list = expenses.filter((e) => e.expense_date.startsWith(month)).sort((a, b) => a.expense_date.localeCompare(b.expense_date))
  const paid = settlements.filter((s) => s.settled_on.startsWith(month) && s.confirmed !== false)
  const day = (d: string) => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const name = (id: string) => names[id] ?? 'Someone'
  const title = new Date(month + '-01T00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  return [
    `${group}: ${title}`,
    `Spent: ${fmt(list.reduce((s, e) => s + e.amount, 0), cur)}`,
    '',
    ...list.map((e) => `${day(e.expense_date)}  ${e.description}  ${fmt(Math.abs(e.amount), cur)} (${name(e.paid_by)} ${e.amount < 0 ? 'received' : 'paid'})`),
    ...(paid.length ? ['', 'Payments:', ...paid.map((s) => `${day(s.settled_on)}  ${name(s.from_user)} paid ${name(s.to_user)} ${fmt(s.amount, cur)}`)] : []),
    '',
    'Still to pay (all time):',
    ...(plan.length ? plan.map((p) => `${name(p.from)} pays ${name(p.to)} ${fmt(p.amount, cur)}`) : ['Nothing. All settled.']),
  ].join('\n')
}

export async function shareStatement(input: Input) {
  const text = statement(input)
  if (navigator.share) { try { await navigator.share({ text }) } catch { /* cancelled */ } }
  else { await navigator.clipboard.writeText(text); toast('Statement copied') }
}
