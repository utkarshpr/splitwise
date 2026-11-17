const CATS: [string, RegExp][] = [
  ['food', /dinner|lunch|breakfast|food|pizza|burger|cafe|restaurant|coffee|snack|zomato|swiggy|biryani|chai|drinks?/i],
  ['groceries', /grocer|vegetable|fruits?|milk|bigbasket|blinkit|zepto|kirana/i],
  ['rent', /\brent\b|maintenance|deposit/i],
  ['entertainment', /movie|netflix|party|game|concert|show|club|spotify|prime|ticket/i],
  ['fuel', /petrol|diesel|fuel|\bcng\b/i],
  ['shopping', /shopping|amazon|flipkart|clothes|shoes|gift/i],
  ['travel', /uber|ola|rapido|cab|taxi|flight|train|bus|hotel|trip|metro|toll|stay/i],
  ['bills', /electricity|wifi|internet|bill|recharge|water|\bgas\b|broadband|subscription/i],
  ['health', /medicine|doctor|pharmacy|hospital|gym|clinic/i],
]

export type Quick = { description: string; amount: number; category: string; participants: string[]; paidBy: string | null }

/** "dinner 1200 with Rahul and Priya, I paid" → structured expense. Rule-based, runs offline. */
export function parseQuick(text: string, members: { id: string; name: string }[], me: string): Quick | null {
  const t = text.trim()
  const am = t.match(/(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i)
  if (!am) return null
  const amount = parseFloat(am[1].replace(/,/g, '')) * (am[2] ? 1000 : 1)
  if (!(amount > 0)) return null

  const mentioned = (n: string) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t)
  const others = members.filter((m) => m.id !== me && mentioned(m.name))

  let paidBy: string | null = null
  if (/\b(i|me)\s+paid\b|\bpaid by me\b/i.test(t)) paidBy = me
  for (const m of others) {
    const n = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\b${n}\\s+paid\\b|\\bpaid by\\s+${n}\\b`, 'i').test(t)) paidBy = m.id
  }

  const everyone = /\b(everyone|all|everybody)\b/i.test(t) || others.length === 0
  const participants = everyone ? members.map((m) => m.id) : [...new Set([me, ...others.map((o) => o.id)])]

  let rest = t.replace(am[0], ' ')
  rest = rest.replace(/\b(i|me)\s+paid\b|\bpaid by me\b/gi, ' ')
  for (const m of members) {
    const n = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    rest = rest.replace(new RegExp(`\\b${n}\\s+paid\\b|\\bpaid by\\s+${n}\\b`, 'gi'), ' ')
  }
  let desc = rest.split(/\b(?:with|between|among|split)\b|,/i)[0]
  desc = desc.replace(/\b(everyone|everybody|all)\b/gi, ' ').replace(/[₹]|\brs\.?\b|\binr\b/gi, '').replace(/^\s*(for|on)\s+/i, '').replace(/\s+/g, ' ').trim()
  if (!desc) desc = 'Expense'
  desc = desc[0].toUpperCase() + desc.slice(1)

  const category = CATS.find(([, re]) => re.test(t))?.[0] ?? 'general'
  return { description: desc, amount, category, participants, paidBy }
}

const SKIP = /total|sub\s?total|tax|gst|cgst|sgst|vat|service|change|cash|card|amount|round|discount|balance|tip/i
/** Pulls "Item name   123.00" lines out of OCR text. */
export function parseReceiptItems(text: string): { name: string; price: number }[] {
  const out: { name: string; price: number }[] = []
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^(.{2,}?)\s+[₹$]?\s*(\d[\d,]*\.\d{2})\s*$/)
    if (!m || SKIP.test(m[1])) continue
    const name = m[1].replace(/^\d+\s*[xX]?\s*/, '').replace(/[^\w\s&'.-]/g, '').trim()
    const price = parseFloat(m[2].replace(/,/g, ''))
    if (name && price > 0) out.push({ name, price })
  }
  return out
}
