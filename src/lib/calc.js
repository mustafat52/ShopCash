import { todayStr, addDays, addMonths, diffDays, round2, monthStart } from './dates'

export const ACCTS = ['till', 'ownerA', 'ownerB', 'bank']
export const ACCT_NAME = { till: 'Shop till', ownerA: 'Yusuf', ownerB: 'Hunaid', bank: 'Bank' }
export const EXTERNAL_NAME = {
  customer: 'Customer',
  supplier: 'Supplier',
  expense: 'Expense',
  personal: 'Personal (partner draw)',
  equity: 'Opening balance',
  adjust: 'Count difference',
  loan: 'Loan',
  other: 'Other',
}
export const nameOf = (k) => ACCT_NAME[k] || EXTERNAL_NAME[k] || k

/** Balance of an account, counting every movement dated on or before `upTo` (all time if omitted). */
export function balance(s, acct, upTo = null) {
  let b = 0
  for (const m of s.movements) {
    if (upTo && m.date > upTo) continue
    if (m.to === acct) b += m.amount
    if (m.from === acct) b -= m.amount
  }
  return round2(b)
}
export const balanceBefore = (s, acct, date) => balance(s, acct, addDays(date, -1))
export const totalMoney = (s, upTo = null) => round2(ACCTS.reduce((a, k) => a + balance(s, k, upTo), 0))

/** Money moved through an account on one date. */
export function dayFlow(s, acct, date) {
  let inn = 0
  let out = 0
  for (const m of s.movements) {
    if (m.date !== date) continue
    if (m.to === acct) inn += m.amount
    if (m.from === acct) out += m.amount
  }
  return { inn: round2(inn), out: round2(out) }
}

export function allocMap(s) {
  const inv = {}
  const bill = {}
  for (const m of s.movements) {
    for (const a of m.alloc || []) {
      const t = a.type === 'invoice' ? inv : bill
      t[a.id] = round2((t[a.id] || 0) + a.amount)
    }
  }
  return { inv, bill }
}

export function statusOf(balanceDue, due, today) {
  if (balanceDue <= 0.005) return 'Paid'
  const d = diffDays(due, today)
  if (d < 0) return 'Overdue'
  if (d <= 7) return 'Due soon'
  return 'Upcoming'
}
function bucketOf(over) {
  if (over <= 0) return 'Not yet due'
  if (over <= 30) return '1-30 days'
  if (over <= 60) return '31-60 days'
  if (over <= 90) return '61-90 days'
  return '90+ days'
}
export const BUCKETS = ['Not yet due', '1-30 days', '31-60 days', '61-90 days', '90+ days']

export function invoicesView(s) {
  const t = todayStr()
  const { inv } = allocMap(s)
  return s.invoices
    .map((i) => {
      const paid = i.paidOverride !== undefined ? round2(i.paidOverride) : round2(inv[i.id] || 0)
      const bal = round2(i.amount - paid - (i.discount || 0))
      const due = addDays(i.date, i.terms || 0)
      const over = Math.max(diffDays(t, due), 0)
      return { ...i, paid, balance: bal, due, status: statusOf(bal, due, t), daysOver: over, bucket: bucketOf(diffDays(t, due)) }
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
}

export function billsView(s) {
  const t = todayStr()
  const { bill } = allocMap(s)
  const chq = Object.fromEntries((s.cheques || []).map((c) => [c.id, c]))
  return s.bills
    .map((b) => {
      const paid = round2(bill[b.id] || 0)
      const bal = round2(b.amount - paid - (b.discount || 0))
      const due = b.pdcDate || addDays(b.date, b.terms || 0)
      const over = Math.max(diffDays(t, due), 0)
      return { ...b, paid, balance: bal, due, status: statusOf(bal, due, t), daysOver: over, bucket: bucketOf(diffDays(t, due)), cheque: chq[b.chequeId] || null }
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
}

export function owedSummary(s) {
  const t = todayStr()
  const inv = invoicesView(s).filter((i) => i.balance > 0.005)
  const bills = billsView(s).filter((b) => b.balance > 0.005)
  const sum = (a, f = () => true) => round2(a.filter(f).reduce((x, y) => x + y.balance, 0))
  const rec = sum(inv)
  const pay = sum(bills)
  const within = (n) => (x) => diffDays(x.due, t) >= 0 && diffDays(x.due, t) <= n
  const in30 = sum(inv, within(30))
  const out30 = sum(bills, within(30))
  const in7 = sum(inv, within(7))
  const out7 = sum(bills, within(7))
  return {
    in7,
    out7,
    receivable: rec,
    recOverdue: sum(inv, (x) => x.status === 'Overdue'),
    payable: pay,
    payOverdue: sum(bills, (x) => x.status === 'Overdue'),
    in30,
    out30,
    gap30: round2(in30 - out30),
    overdueInv: inv.filter((x) => x.status === 'Overdue').sort((a, b) => b.daysOver - a.daysOver),
    overdueBills: bills.filter((x) => x.status === 'Overdue').sort((a, b) => b.daysOver - a.daysOver),
    soonInv: inv.filter((x) => x.status === 'Due soon'),
    soonBills: bills.filter((x) => x.status === 'Due soon'),
    openInv: inv,
    openBills: bills,
  }
}

export function aging(items) {
  const out = Object.fromEntries(BUCKETS.map((b) => [b, 0]))
  for (const x of items) if (x.balance > 0.005) out[x.bucket] = round2(out[x.bucket] + x.balance)
  return out
}

/** Date of the oldest cash an owner is still holding (first in, first out). */
export function custodyAge(s, owner) {
  const ms = s.movements.filter((m) => m.to === owner || m.from === owner).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  const q = []
  for (const m of ms) {
    if (m.to === owner) q.push({ date: m.date, amt: m.amount })
    else {
      let left = m.amount
      while (left > 0.005 && q.length) {
        const use = Math.min(left, q[0].amt)
        q[0].amt = round2(q[0].amt - use)
        left = round2(left - use)
        if (q[0].amt <= 0.005) q.shift()
      }
    }
  }
  return q.length ? q[0].date : null
}

export function custodyBreakdown(s, owner) {
  const sum = (f) => round2(s.movements.filter(f).reduce((a, m) => a + m.amount, 0))
  return {
    taken: sum((m) => m.to === owner),
    deposited: sum((m) => m.from === owner && m.to === 'bank'),
    returned: sum((m) => m.from === owner && m.to === 'till'),
    spent: sum((m) => m.from === owner && m.to === 'expense'),
    suppliers: sum((m) => m.from === owner && m.to === 'supplier'),
    kept: sum((m) => m.from === owner && m.to === 'personal'),
  }
}

/** One owner's cash, entry by entry: what came to him, where each amount went, and what he is carrying after each line. */
export function ownerStatement(s, owner) {
  const ms = s.movements.filter((m) => m.to === owner || m.from === owner).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  let run = 0
  return ms.map((m) => {
    const got = m.to === owner
    run = round2(run + (got ? m.amount : -m.amount))
    const where = got ? nameOf(m.from) : nameOf(m.to)
    return { m, got, amount: m.amount, where, run }
  })
}

export function statementInfo(s) {
  const lines = s.statement
  const matchedIds = new Set(lines.map((l) => l.movementId).filter(Boolean))
  const unmatchedLines = lines.filter((l) => !l.movementId)
  const bankMovs = s.movements.filter((m) => (m.to === 'bank' || m.from === 'bank') && m.kind !== 'opening')
  const notOnStatement = bankMovs.filter((m) => !matchedIds.has(m.id))
  const stmtBalance = round2(s.statementOpening + lines.reduce((a, l) => a + (l.in || 0) - (l.out || 0), 0))
  return { unmatchedLines, notOnStatement, stmtBalance, sysBalance: balance(s, 'bank') }
}

/** Everything that moved an account (the till or the bank) on one day, grouped into plain-language lines.
 *  Built from the same ledger as every other figure, so opening + in - out always equals the closing balance. */
export function dayBreakdown(s, acct, date) {
  const rows = new Map()
  const put = (dir, label, amt) => { const k = dir + '|' + label; const r = rows.get(k) || { dir, label, amount: 0, count: 0 }; r.amount = round2(r.amount + amt); r.count++; rows.set(k, r) }
  for (const m of s.movements) {
    if (m.date !== date) continue
    const inn = m.to === acct, out = m.from === acct
    if (!inn && !out) continue
    const other = inn ? m.from : m.to
    const note = String(m.note || '')
    let label
    if (other === 'customer') label = note.startsWith('Payment from') ? 'Collected from customers' : acct === 'till' ? 'Cash sales' : m.method === 'POS' ? 'Card (POS) sales' : 'Sales paid by transfer or cheque'
    else if (other === 'supplier') label = 'Paid to suppliers'
    else if (other === 'expense') label = /^bank charge/i.test(note) ? 'Bank charges' : 'Expenses'
    else if (other === 'ownerA' || other === 'ownerB') label = inn ? (acct === 'till' ? `Returned by ${nameOf(other)}` : `Cash deposited by ${nameOf(other)}`) : `Taken by ${nameOf(other)}`
    else if (other === 'bank') label = inn ? 'Withdrawn from the bank' : 'Banked from the till'
    else if (other === 'till') label = inn ? 'Banked from the till' : 'Withdrawn for the till'
    else if (other === 'loan') label = inn ? 'Loan received' : 'Loan installments'
    else if (other === 'adjust') label = 'Count difference adjustment'
    else if (other === 'equity') label = 'Opening balance'
    else label = 'Other'
    put(inn ? 'in' : 'out', label, m.amount)
  }
  const list = [...rows.values()]
  const inn = round2(list.filter((r) => r.dir === 'in').reduce((a, r) => a + r.amount, 0))
  const out = round2(list.filter((r) => r.dir === 'out').reduce((a, r) => a + r.amount, 0))
  const opening = balanceBefore(s, acct, date)
  return { opening, ins: list.filter((r) => r.dir === 'in'), outs: list.filter((r) => r.dir === 'out'), inn, out, closing: round2(opening + inn - out), system: balance(s, acct, date) }
}

export function dayTill(s, date) {
  if (s.acctView && s.acctView.date === date) return s.acctView.till // accountant: totals only, no ledger
  const opening = balanceBefore(s, 'till', date)
  const { inn, out } = dayFlow(s, 'till', date)
  return { opening, inn, out, closing: balance(s, 'till', date) }
}

export function salesOn(s, date) {
  const rows = invoicesView(s).filter((i) => i.date === date)
  return { rows, total: round2(rows.reduce((a, i) => a + i.amount, 0)), cash: round2(rows.filter((i) => i.type !== 'Credit').reduce((a, i) => a + i.amount, 0)), credit: round2(rows.filter((i) => i.type === 'Credit').reduce((a, i) => a + i.amount, 0)) }
}

export function nextInvoiceNo(s) {
  if (s.acctView) return String(s.acctView.nextInvoiceNo)
  const nums = s.invoices.map((i) => parseInt(i.no, 10)).filter((n) => !Number.isNaN(n))
  return String(nums.length ? Math.max(...nums) + 1 : 1)
}
export function nextBillNo(s) {
  const nums = s.bills.map((i) => parseInt(i.no, 10)).filter((n) => !Number.isNaN(n))
  return String(nums.length ? Math.max(...nums) + 1 : 1001)
}

export function attentionItems(s) {
  const t = todayStr()
  const items = []
  for (const o of ['ownerA', 'ownerB']) {
    const bal = balance(s, o)
    const since = custodyAge(s, o)
    if (bal > 0.005 && since) {
      const days = diffDays(t, since)
      if (days >= 1) items.push({ level: 'bad', text: `${ACCT_NAME[o]} has carried ${bal.toLocaleString('en-US', { minimumFractionDigits: 2 })} for ${days} day${days > 1 ? 's' : ''} with no bank deposit.`, go: 'custody' })
    }
  }
  const st = statementInfo(s)
  if (st.unmatchedLines.length) items.push({ level: 'warn', text: `${st.unmatchedLines.length} bank statement line${st.unmatchedLines.length > 1 ? 's have' : ' has'} no matching entry.`, go: 'bank' })
  const un = unclosedDays(s)
  if (un.length) items.push({ level: un.length > 1 || un[0] < addDays(t, -1) ? 'bad' : 'warn', text: `${un.length} earlier day${un.length > 1 ? 's have' : ' has'} not been closed (${un.slice(0, 4).map(fmtDay).join(', ')}${un.length > 4 ? ', ...' : ''}). Count the till and close ${un.length > 1 ? 'them' : 'it'}.`, go: 'dayclose' })
  for (const d of [addDays(t, -1), addDays(t, -2), addDays(t, -3), addDays(t, -4), addDays(t, -5), addDays(t, -6), addDays(t, -7)]) {
    const c = s.closedDays[d]
    if (c?.uncounted) items.push({ level: 'info', text: `${fmtDay(d)} was closed without a count (${c.reason}).`, go: 'dayclose' })
  }
  const ow = owedSummary(s)
  if (ow.overdueInv.length) items.push({ level: 'info', text: `${ow.overdueInv.length} customer invoice${ow.overdueInv.length > 1 ? 's are' : ' is'} overdue.`, go: 'sales' })
  if (ow.overdueBills.length) items.push({ level: 'info', text: `${ow.overdueBills.length} supplier bill${ow.overdueBills.length > 1 ? 's are' : ' is'} overdue.`, go: 'purchases' })
  return items
}

export function loanSchedule(loan) {
  return Array.from({ length: loan.term }, (_, i) => {
    const n = i + 1
    const p = loan.paid[n]
    const due = loan.dues[i]
    const d = diffDays(due, todayStr())
    return { n, due, amount: loan.installment, paid: !!p, paidOn: p?.date || null, movementId: p?.movementId || null, status: p ? 'Paid' : d < 0 ? 'OVERDUE' : d <= 7 ? 'Due soon' : 'Upcoming' }
  })
}


/* ================================================================ v2 reports */
export const CASH_ACCTS = ['till', 'ownerA', 'ownerB']
const isCash = (k) => CASH_ACCTS.includes(k)
const sumAmt = (arr) => round2(arr.reduce((a, m) => a + m.amount, 0))

/** Spread an amount over open items, oldest due date first (preview of what the server does). */
export function allocateOldestFirst(items, amount) {
  let left = round2(amount)
  const out = []
  for (const it of [...items].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id))) {
    if (left <= 0.005) break
    const use = Math.min(left, it.balance)
    if (use > 0.005) { out.push({ id: it.id, no: it.no, amount: round2(use) }); left = round2(left - use) }
  }
  return { parts: out, leftover: left }
}

/** Label for a movement that crosses the line between cash and the outside world, or the bank and everything else. */
export function flowLabel(m) {
  switch (m.kind) {
    case 'receipt': return 'Customer receipts'
    case 'payment': return 'Supplier payments'
    case 'expense': case 'spend': return 'Expenses'
    case 'deposit': return 'Cash deposits to bank'
    case 'withdraw': return 'Cash withdrawals from bank'
    case 'draw': case 'keep': return 'Partner draws'
    case 'repay': return 'Partner repayments'
    case 'loan': case 'loan_in': return m.kind === 'loan_in' ? 'Loan received' : 'Loan payments'
    case 'adjust': return 'Count differences'
    case 'bank_in': case 'bank_out': return 'Other bank entries'
    case 'opening': return 'Opening balance'
    default: return 'Other'
  }
}

/** Bank register type, as in the Excel bank register. */
export function bankType(m) {
  const into = m.to === 'bank'
  if (m.kind === 'opening') return 'Opening balance'
  if (into) {
    if (m.kind === 'deposit') return 'Cash Deposit'
    if (m.kind === 'loan_in') return 'Loan Received'
    if (m.kind === 'repay') return 'Partner Repayment'
    if (m.method === 'POS') return 'POS Settlement'
    return m.method === 'Cheque' ? 'Cheque Received' : 'Bank Transfer In'
  }
  if (m.kind === 'withdraw') return 'Cash Withdrawal'
  if (m.to === 'expense') return m.kind === 'expense' && /fee|charge/i.test(m.note || '') ? 'Bank Charge' : 'Expense paid by bank'
  if (m.kind === 'loan') return 'Loan Payment'
  if (m.kind === 'draw') return 'Partner Draw'
  return m.method === 'Cheque' ? 'Cheque Issued' : 'Bank Transfer Out'
}

const byDate = (s) => {
  const map = new Map()
  for (const m of s.movements) { if (!map.has(m.date)) map.set(m.date, []); map.get(m.date).push(m) }
  return map
}
const position = (s, upTo) => {
  let cash = 0, bank = 0
  for (const m of s.movements) {
    if (upTo !== null && m.date > upTo) continue
    if (isCash(m.to)) cash += m.amount
    if (isCash(m.from)) cash -= m.amount
    if (m.to === 'bank') bank += m.amount
    if (m.from === 'bank') bank -= m.amount
  }
  return { cash: round2(cash), bank: round2(bank) }
}
export const cashBankOn = (s, date) => position(s, date)
export const cashInHand = (s) => round2(CASH_ACCTS.reduce((a, k) => a + balance(s, k), 0))

/** One row per day from `from` to `to`: cash (till + both owners) and bank, opening, in, out, closing. */
export function cashFlow(s, from, to) {
  const map = byDate(s)
  const start = position(s, addDays(from, -1))
  let cash = start.cash, bank = start.bank
  const rows = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const ms = map.get(d) || []
    const o = { date: d, openCash: cash, openBank: bank, cashIn: 0, cashOut: 0, bankIn: 0, bankOut: 0 }
    for (const m of ms) {
      const fc = isCash(m.from), tc = isCash(m.to)
      if (tc && !fc) o.cashIn += m.amount
      if (fc && !tc) o.cashOut += m.amount
      if (m.to === 'bank' && m.from !== 'bank') o.bankIn += m.amount
      if (m.from === 'bank' && m.to !== 'bank') o.bankOut += m.amount
    }
    cash = round2(cash + o.cashIn - o.cashOut)
    bank = round2(bank + o.bankIn - o.bankOut)
    rows.push({ ...o, cashIn: round2(o.cashIn), cashOut: round2(o.cashOut), bankIn: round2(o.bankIn), bankOut: round2(o.bankOut), closeCash: cash, closeBank: bank, total: round2(cash + bank), alert: cash < -0.005 || bank < -0.005 ? 'CHECK, NEGATIVE' : 'OK' })
  }
  return rows
}

const groupBy = (arr, f) => {
  const g = {}
  for (const m of arr) { const k = f(m); (g[k] ||= []).push(m) }
  return Object.entries(g).map(([label, items]) => ({ label, items, total: sumAmt(items) })).sort((a, b) => b.total - a.total)
}

/** Every entry behind one day's totals. */
export function dayDetail(s, date) {
  const ms = s.movements.filter((m) => m.date === date)
  const pos = position(s, date)
  const prev = position(s, addDays(date, -1))
  const cashIn = ms.filter((m) => isCash(m.to) && !isCash(m.from))
  const cashOut = ms.filter((m) => isCash(m.from) && !isCash(m.to))
  const bankIn = ms.filter((m) => m.to === 'bank' && m.from !== 'bank')
  const bankOut = ms.filter((m) => m.from === 'bank' && m.to !== 'bank')
  const internal = ms.filter((m) => isCash(m.from) && isCash(m.to))
  return { cashIn: groupBy(cashIn, flowLabel), cashOut: groupBy(cashOut, flowLabel), bankIn: groupBy(bankIn, bankType), bankOut: groupBy(bankOut, bankType), internal, totals: { cashIn: sumAmt(cashIn), cashOut: sumAmt(cashOut), bankIn: sumAmt(bankIn), bankOut: sumAmt(bankOut) }, openCash: prev.cash, closeCash: pos.cash, openBank: prev.bank, closeBank: pos.bank }
}

export function periodBreakdown(s, from, to) {
  const ms = s.movements.filter((m) => m.date >= from && m.date <= to)
  const cashIn = ms.filter((m) => isCash(m.to) && !isCash(m.from))
  const cashOut = ms.filter((m) => isCash(m.from) && !isCash(m.to))
  const bankMs = ms.filter((m) => (m.to === 'bank') !== (m.from === 'bank'))
  const exp = ms.filter((m) => m.to === 'expense')
  const open = position(s, addDays(from, -1))
  const close = position(s, to)
  return {
    open, close,
    cashIn: groupBy(cashIn, flowLabel), cashOut: groupBy(cashOut, flowLabel),
    totalCashIn: sumAmt(cashIn), totalCashOut: sumAmt(cashOut),
    expenses: ['Direct', 'Indirect', 'Miscellaneous', 'Daily'].map((c) => ({ label: c, total: sumAmt(exp.filter((m) => (m.category || 'Indirect') === c)) })),
    bank: groupBy(bankMs, bankType).map((g) => ({ ...g, inn: sumAmt(g.items.filter((m) => m.to === 'bank')), out: sumAmt(g.items.filter((m) => m.from === 'bank')) })),
    days: cashFlow(s, from, to),
  }
}

export function bankLedger(s) {
  const ms = s.movements.filter((m) => m.to === 'bank' || m.from === 'bank').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  let run = 0
  return ms.map((m) => { const inn = m.to === 'bank' ? m.amount : 0; const out = m.from === 'bank' ? m.amount : 0; run = round2(run + inn - out); return { ...m, type: bankType(m), inn, out, running: run } })
}

export function loanSummary(s) {
  return s.loans.map((l) => {
    if (l.kind === 'lump') {
      const repaid = sumAmt(s.movements.filter((m) => m.refLoan === l.id && m.kind === 'loan'))
      return { ...l, repaid: round2(repaid + (l.repaidBefore || 0)), outstanding: round2(l.principal - (l.repaidBefore || 0) - repaid), unpaid: 0, finalDue: l.lumpDue }
    }
    const sch = loanSchedule(l)
    const unpaid = sch.filter((x) => !x.paid)
    return { ...l, schedule: sch, unpaid: unpaid.length, outstanding: round2(unpaid.length * l.installment), finalDue: l.dues[l.dues.length - 1], repaid: round2((sch.length - unpaid.length) * l.installment) }
  })
}

export function financialPosition(s) {
  const owed = owedSummary(s)
  const loans = loanSummary(s)
  const inst = round2(loans.filter((l) => l.kind !== 'lump').reduce((a, l) => a + l.outstanding, 0))
  const lump = round2(loans.filter((l) => l.kind === 'lump').reduce((a, l) => a + l.outstanding, 0))
  const contingent = round2(loans.reduce((a, l) => a + (l.contingent || 0), 0))
  const cash = cashInHand(s), bank = balance(s, 'bank')
  const st = s.settings || {}
  return {
    cash, bank, total: round2(cash + bank),
    receivable: owed.receivable, recCount: owed.openInv.length, recOverdue: owed.recOverdue,
    payable: owed.payable, payCount: owed.openBills.length, payOverdue: owed.payOverdue,
    loans, inst, lump, contingent, lumpPlusContingent: round2(lump + contingent), loanTotal: round2(inst + lump),
    personalNote: st.fp_personal_note || '', personalAmount: Number(st.fp_personal_amount || 0),
    unrecNote: st.fp_unrec_note || '', unrecAmount: Number(st.fp_unrec_amount || 0),
  }
}

/** Customer vs supplier payment terms, weighted by amount. */
export function termsGap(s) {
  const t = todayStr()
  const w = (items, days) => { const tot = items.reduce((a, x) => a + x.amount, 0); return tot ? round2(items.reduce((a, x) => a + x.amount * days(x), 0) / tot) : 0 }
  const dpo = w(s.bills, (b) => diffDays(b.pdcDate || addDays(b.date, b.terms || 0), b.date))
  const dso = w(s.invoices.filter((i) => i.type === 'Credit'), (i) => i.terms || 0)
  const since = addDays(t, -90)
  const daily = round2(s.bills.filter((b) => b.date > since && b.date <= t).reduce((a, b) => a + b.amount, 0) / 90)
  const gap = round2(dso - dpo)
  return { dpo, dso, gap, daily, buffer: round2(Math.max(gap, 0) * daily) }
}

export function discountsTracker(s) {
  const ms = monthStart(todayStr())
  const sum = (arr, month) => round2(arr.filter((x) => x.discount > 0 && (!month || (x.discountDate && x.discountDate >= ms && x.discountDate <= todayStr()))).reduce((a, x) => a + x.discount, 0))
  return { givenAll: sum(s.invoices), givenMonth: sum(s.invoices, true), receivedAll: sum(s.bills), receivedMonth: sum(s.bills, true) }
}

export function monthSales(s) {
  const t = todayStr(), ms = monthStart(t)
  const rows = s.invoices.filter((i) => i.date >= ms && i.date <= t)
  const cash = round2(rows.filter((i) => i.type !== 'Credit').reduce((a, i) => a + i.amount, 0))
  const credit = round2(rows.filter((i) => i.type === 'Credit').reduce((a, i) => a + i.amount, 0))
  return { cash, credit, total: round2(cash + credit) }
}

/** Items that need a decision today. */
export function actionLists(s) {
  const t = todayStr()
  const ow = owedSummary(s)
  const within7 = (x) => diffDays(x.due, t) >= 0 && diffDays(x.due, t) <= 7
  const pdc = ow.openBills.filter((b) => b.pdcDate && diffDays(b.pdcDate, t) >= 0 && diffDays(b.pdcDate, t) <= 7)
  const loanRows = []
  for (const l of loanSummary(s)) {
    if (l.kind === 'lump') { if (l.outstanding > 0.005 && l.lumpDue && diffDays(l.lumpDue, t) <= 7) loanRows.push({ loan: l.lender, label: 'Lump sum', amount: l.outstanding, due: l.lumpDue, status: diffDays(l.lumpDue, t) < 0 ? 'OVERDUE' : 'Due soon' }); continue }
    for (const x of l.schedule) if (x.status === 'OVERDUE' || x.status === 'Due soon') loanRows.push({ loan: l.lender, label: `Installment ${x.n}`, amount: x.amount, due: x.due, status: x.status })
  }
  return {
    overdueInv: ow.overdueInv, overdueBills: ow.overdueBills,
    soonInv: ow.openInv.filter(within7).sort((a, b) => (a.due < b.due ? -1 : 1)), soonBills: ow.openBills.filter(within7).sort((a, b) => (a.due < b.due ? -1 : 1)),
    pdc, loans: loanRows,
  }
}

const fmtDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Earlier days (up to 14 back, not before the first entry) that nobody has closed yet, oldest first. */
export function unclosedDays(s) {
  const t = todayStr()
  if (s.acctView) return (s.acctView.unclosed || []).filter((d) => d < t && !s.closedDays[d])
  const first = s.movements.reduce((m, x) => (x.kind !== 'import' && x.date < m ? x.date : m), t)   // payments loaded from the old Excel do not count as shop days
  const out = []
  for (let i = 14; i >= 1; i--) { const d = addDays(t, -i); if (d >= first && !s.closedDays[d]) out.push(d) }
  return out
}

/** Day cash tracker: owners' cash and the shop till against the counted till. */
export function dayTracker(s, days = 14) {
  const t = todayStr()
  return Array.from({ length: days }, (_, i) => addDays(t, -i)).map((date) => {
    const c = s.closedDays[date]
    const till = balance(s, 'till', date)
    return { date, withA: balance(s, 'ownerA', date), withB: balance(s, 'ownerB', date), till, counted: c ? c.counted : null, diff: c ? c.diff : null, status: !c ? 'Not closed' : c.uncounted ? 'Uncounted' : Math.abs(c.diff) < 0.005 ? 'OK' : c.diff < 0 ? 'SHORT' : 'EXCESS', reason: c?.reason || '' }
  })
}

/** Totals for a search on invoices or bills. */
export function searchTotals(rows) {
  const open = rows.filter((x) => x.balance > 0.005)
  return {
    count: rows.length, amount: round2(rows.reduce((a, x) => a + x.amount, 0)), paid: round2(rows.reduce((a, x) => a + x.paid, 0)),
    pending: round2(open.reduce((a, x) => a + x.balance, 0)), pendingCount: open.length,
    overdue: round2(open.filter((x) => x.status === 'Overdue').reduce((a, x) => a + x.balance, 0)),
    earliest: open.length ? open.map((x) => x.due).sort()[0] : null,
  }
}

/* ---------------------------------------------------------------- planning */
const num = (x) => Number(x) || 0
export function planFromSettings(st = {}) {
  return { start: st.plan_start || `${new Date().getFullYear()}-01-01`, startLoss: num(st.plan_start_loss), installment: num(st.plan_installment), term: num(st.plan_term),
    baseSales: num(st.plan_base_sales), baseGp: num(st.plan_base_gp), growth: num(st.plan_growth), p1: num(st.plan_p1), p2: num(st.plan_p2), fixed: num(st.plan_fixed),
    gCons: num(st.plan_g_cons), gTarget: num(st.plan_g_target) }
}
/** 36 months. A month with an actual uses it. Otherwise sales and gross profit stay flat, stepping up by `growth` once a year. */
export function forecast(plan, actuals, growth, months = 36) {
  const rows = []
  let sales = 0, gp = 0, cum = plan.startLoss
  for (let i = 0; i < months; i++) {
    const month = addMonths(plan.start, i)
    const a = actuals[month]
    if (i === 0) { sales = a ? a.sales : plan.baseSales; gp = a ? a.gp : plan.baseGp }
    else if (a) { sales = a.sales; gp = a.gp }
    else if (i % 12 === 0) { sales = round2(sales * (1 + growth)); gp = round2(gp * (1 + growth)) }
    const withdrawals = plan.p1 + plan.p2
    const active = i < plan.term
    const loan = active ? plan.installment : 0
    const net = round2(gp - withdrawals - loan - plan.fixed)
    cum = round2(cum + net)
    rows.push({ month, sales, gp, withdrawals, active, loan, fixed: plan.fixed, net, cum, actual: !!a, status: net >= 0 ? 'Profitable month' : 'Still loss-making' })
  }
  const firstProfit = rows.find((r) => r.net >= 0)
  const recovered = rows.find((r) => r.cum >= 0)
  return { rows, firstProfit: firstProfit?.month || null, recovered: recovered?.month || null, cum36: rows[rows.length - 1].cum }
}