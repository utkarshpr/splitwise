import { CATEGORIES, type Expense } from '../lib/types'

export type Filter = { text: string; person: string; month: string; category: string }
export const NO_FILTER: Filter = { text: '', person: '', month: '', category: '' }

/** A person matches if they paid or have a share. */
export const matches = (e: Expense, f: Filter) =>
  (!f.text || `${e.description} ${e.notes ?? ''}`.toLowerCase().includes(f.text.trim().toLowerCase())) &&
  (!f.person || e.paid_by === f.person || e.expense_splits.some((s) => s.user_id === f.person)) &&
  (!f.month || e.expense_date.startsWith(f.month)) &&
  (!f.category || e.category === f.category)

export default function FilterBar({ value, set, expenses, names }: { value: Filter; set: (f: Filter) => void; expenses: Expense[]; names: Record<string, string> }) {
  const months = [...new Set(expenses.map((e) => e.expense_date.slice(0, 7)))].sort().reverse()
  const pick = (key: keyof Filter, label: string, options: [string, string][]) => (
    <select aria-label={label} className="input !min-w-0 !px-2 !py-2 text-sm" value={value[key]} onChange={(e) => set({ ...value, [key]: e.target.value })}>
      <option value="">{label}</option>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  )
  return (
    <div className="no-print space-y-2">
      <input className="input" type="search" placeholder="Search expenses" value={value.text} onChange={(e) => set({ ...value, text: e.target.value })} />
      <div className="grid grid-cols-3 gap-2">
        {pick('person', 'Anyone', Object.entries(names))}
        {pick('month', 'Any month', months.map((m) => [m, new Date(m + '-01T00:00').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })]))}
        {pick('category', 'Category', CATEGORIES.map((c) => [c, c[0].toUpperCase() + c.slice(1)]))}
      </div>
    </div>
  )
}
