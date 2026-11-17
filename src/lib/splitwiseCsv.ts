export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = [] }
    else cell += c
  }
  row.push(cell); if (row.some((x) => x !== '')) rows.push(row)
  return rows
}

export type ImportedExpense = { date: string; description: string; category: string; amount: number; payer: string; shares: Record<string, number> }
export type ImportedPayment = { date: string; from: string; to: string; amount: number }

/** Splitwise export: Date, Description, Category, Cost, Currency, <one net-balance column per person>. */
export function parseSplitwise(text: string) {
  const rows = parseCsv(text)
  if (rows.length < 2) throw new Error('That file looks empty')
  const head = rows[0].map((h) => h.trim())
  const iCost = head.findIndex((h) => /^cost$/i.test(h))
  const iDate = head.findIndex((h) => /^date$/i.test(h))
  const iDesc = head.findIndex((h) => /^description$/i.test(h))
  const iCat = head.findIndex((h) => /^category$/i.test(h))
  const iCur = head.findIndex((h) => /^currency$/i.test(h))
  if (iCost < 0 || iDate < 0 || iDesc < 0) throw new Error('This does not look like a Splitwise CSV export')
  const personStart = Math.max(iCost, iCur, iCat) + 1
  const people = head.slice(personStart).filter(Boolean)
  const expenses: ImportedExpense[] = [], payments: ImportedPayment[] = []
  for (const r of rows.slice(1)) {
    const desc = (r[iDesc] ?? '').trim()
    if (!desc || /^total balance$/i.test(desc)) continue
    const cost = parseFloat(r[iCost])
    if (!(cost > 0)) continue
    const net: Record<string, number> = {}
    people.forEach((p, k) => { net[p] = parseFloat(r[personStart + k]) || 0 })
    const entries = Object.entries(net)
    const date = (r[iDate] ?? '').slice(0, 10)
    const payer = entries.sort((a, b) => b[1] - a[1])[0]
    if (!payer || payer[1] <= 0) continue
    if (/payment/i.test(r[iCat] ?? '') || /settle all|paid/i.test(desc) && entries.filter(([, v]) => v !== 0).length === 2) {
      const to = entries.find(([, v]) => v < 0)
      if (to) payments.push({ date, from: payer[0], to: to[0], amount: cost })
      continue
    }
    const shares: Record<string, number> = {}
    let others = 0
    for (const [p, v] of entries) if (p !== payer[0] && v < 0) { shares[p] = -v; others += -v }
    const own = +(cost - others).toFixed(2)
    if (own > 0) shares[payer[0]] = own
    expenses.push({ date, description: desc, category: (r[iCat] ?? 'general').toLowerCase(), amount: cost, payer: payer[0], shares })
  }
  return { people, expenses, payments }
}
