import { useMemo, useState } from 'react'
import { invoicesView, billsView, balance, nameOf } from '../lib/calc'
import { todayStr, addDays, monthStart, money, round2, shortDate, showDate } from '../lib/dates'
import { Card, Tile, Empty, StatusPill } from '../components'
import { isUnnamed } from '../lib/export'

const sum = (a, f) => round2(a.reduce((x, y) => x + f(y), 0))
const within = (d, a, b) => d >= a && d <= b
const weekStart = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7))   // Monday
const methodOf = (m) => (m.to === 'till' ? 'Cash' : m.method === 'POS' ? 'Card (POS)' : m.method === 'Cheque' ? 'Cheque' : 'Bank transfer')
const METHODS = ['Cash', 'Card (POS)', 'Bank transfer', 'Cheque']
const catOf = (m) => (m.category || (/charge|fee/i.test(m.note || '') ? 'Bank charges' : 'Other'))

/** Everything about one day on one page, with the week and month to date and where all the money is right now. */
export default function DailyReport({ s }) {
  const today = todayStr()
  const [date, setDate] = useState(today)
  const d = date > today ? today : date
  const wk = weekStart(d), mo = monthStart(d)
  const periods = [['Day', d, d], ['Week to date', wk, d], ['Month to date', mo, d]]

  const invoices = useMemo(() => invoicesView(s), [s])
  const bills = useMemo(() => billsView(s), [s])
  const receipts = s.movements.filter((m) => m.from === 'customer' && (m.to === 'till' || m.to === 'bank'))
  const supplierPays = s.movements.filter((m) => m.to === 'supplier')
  const expenses = s.movements.filter((m) => m.to === 'expense')

  const daySales = invoices.filter((i) => i.date === d).sort((a, b) => a.id - b.id)
  const dayReceipts = receipts.filter((m) => m.date === d)
  const byMethod = METHODS.map((k) => { const r = dayReceipts.filter((m) => methodOf(m) === k); return { k, n: r.length, v: sum(r, (m) => m.amount) } })
  const received = sum(dayReceipts, (m) => m.amount)
  const dayBills = bills.filter((b) => b.date === d).sort((a, b) => a.id - b.id)
  const dayPays = supplierPays.filter((m) => m.date === d)
  const dayExp = expenses.filter((m) => m.date === d)

  const glance = periods.map(([label, a, b]) => ({
    label, a, b,
    sales: sum(invoices.filter((i) => within(i.date, a, b)), (i) => i.amount - (i.discount || 0)),
    received: sum(receipts.filter((m) => within(m.date, a, b)), (m) => m.amount),
    purchases: sum(bills.filter((x) => within(x.date, a, b)), (x) => x.amount - (x.discount || 0)),
    paid: sum(supplierPays.filter((m) => within(m.date, a, b)), (m) => m.amount),
    spent: sum(expenses.filter((m) => within(m.date, a, b)), (m) => m.amount),
  }))
  const cats = [...new Set(expenses.filter((m) => within(m.date, mo, d)).map(catOf))].sort()
  const catRow = (c) => periods.map(([, a, b]) => sum(expenses.filter((m) => within(m.date, a, b) && catOf(m) === c), (m) => m.amount))

  // Who owes us, and whom we owe, as of now.
  const owedBy = useMemo(() => {
    const by = new Map()
    for (const i of invoices.filter((x) => x.balance > 0.005)) {
      const k = isUnnamed(i.customer) ? 'Cash customer' : i.customer
      const r = by.get(k) || { name: k, n: 0, owed: 0, over: 0, next: null }
      r.n++; r.owed = round2(r.owed + i.balance); if (i.status === 'Overdue') r.over = round2(r.over + i.balance)
      if (!r.next || i.due < r.next) r.next = i.due
      by.set(k, r)
    }
    return [...by.values()].sort((a, b) => b.owed - a.owed)
  }, [invoices])
  const weOwe = useMemo(() => {
    const by = new Map()
    for (const b of bills.filter((x) => x.balance > 0.005)) {
      const k = b.supplier.trim().toLowerCase()
      const r = by.get(k) || { name: b.supplier, n: 0, owed: 0, over: 0, next: null }
      r.n++; r.owed = round2(r.owed + b.balance); if (b.status === 'Overdue') r.over = round2(r.over + b.balance)
      if (!r.next || b.due < r.next) r.next = b.due
      by.set(k, r)
    }
    return [...by.values()].sort((a, b) => b.owed - a.owed)
  }, [bills])

  const acct = [['Shop till', balance(s, 'till')], ['Bank', balance(s, 'bank')], ['Yusuf (carrying)', balance(s, 'ownerA')], ['Hunaid (carrying)', balance(s, 'ownerB')]]
  const allMoney = round2(acct.reduce((a, [, v]) => a + v, 0))
  const fromName = (k) => ({ till: 'Shop till', bank: 'Bank', ownerA: 'Yusuf', ownerB: 'Hunaid' }[k] || nameOf(k))

  return (
    <>
      <div className="topbar">
        <div><h1>Daily report</h1><div className="muted">{showDate(d)}{d === today ? ' (today)' : ''}</div></div>
        <div className="row dr-nav">
          <button type="button" className="btn sm" onClick={() => setDate(addDays(d, -1))} aria-label="Previous day">‹ Previous</button>
          <input type="date" aria-label="Report date" value={d} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ width: 150 }} />
          <button type="button" className="btn sm" onClick={() => setDate(addDays(d, 1))} disabled={d >= today} aria-label="Next day">Next ›</button>
          {d !== today && <button type="button" className="btn sm" onClick={() => setDate(today)}>Today</button>}
          <button type="button" className="btn sm" onClick={() => window.print()}>Print</button>
        </div>
      </div>

      <div className="tiles">
        <Tile label="Sales" value={money(glance[0].sales)} sub={`${daySales.length} invoice${daySales.length === 1 ? '' : 's'} after discounts`} />
        <Tile label="Money received" value={money(received)} sub={`${dayReceipts.length} receipt${dayReceipts.length === 1 ? '' : 's'}, all methods`} />
        <Tile label="Paid to suppliers" value={money(glance[0].paid)} sub={`${dayPays.length} payment${dayPays.length === 1 ? '' : 's'}`} />
        <Tile label="Expenses" value={money(glance[0].spent)} sub={`${dayExp.length} entr${dayExp.length === 1 ? 'y' : 'ies'}`} />
      </div>

      <Card title="Day, week and month" right={`Week starts Monday ${shortDate(wk)}; month starts ${shortDate(mo)}`}>
        <div className="tw"><table className="stack-tbl">
          <thead><tr><th></th>{glance.map((g) => <th key={g.label} className="num">{g.label}</th>)}</tr></thead>
          <tbody>
            {[['Sales (after discounts)', 'sales'], ['Money received', 'received'], ['Purchases (bills)', 'purchases'], ['Paid to suppliers', 'paid'], ['Expenses', 'spent']].map(([l, k]) => (
              <tr key={k}><td>{l}</td>{glance.map((g) => <td key={g.label} className="num" data-label={g.label}>{money(g[k])}</td>)}</tr>
            ))}
          </tbody>
        </table></div>
      </Card>

      <Card title={`Sales on ${shortDate(d)}`} right={daySales.length ? `${daySales.length} invoice${daySales.length === 1 ? '' : 's'}` : ''}>
        {daySales.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Invoice</th><th>Customer</th><th>Type</th><th className="num">Amount</th><th className="num">Discount</th><th className="num">Received</th><th className="num">Still owed</th><th>Status</th></tr></thead>
            <tbody>{daySales.map((i) => (
              <tr key={i.id}><td data-label="Invoice">{i.no}</td><td data-label="Customer">{i.customer}</td><td data-label="Type">{i.type}</td>
                <td className="num" data-label="Amount">{money(i.amount)}</td><td className="num" data-label="Discount">{i.discount ? money(i.discount) : ''}</td>
                <td className="num" data-label="Received">{money(i.paid)}</td><td className="num" data-label="Still owed">{i.balance > 0.005 ? <b className="warnc">{money(i.balance)}</b> : ''}</td>
                <td data-label="Status"><StatusPill status={i.status} /></td></tr>))}</tbody>
            <tfoot><tr><td colSpan={3}><b>Total</b></td><td className="num">{money(sum(daySales, (i) => i.amount))}</td><td className="num">{money(sum(daySales, (i) => i.discount || 0))}</td><td className="num">{money(sum(daySales, (i) => i.paid))}</td><td className="num"><b>{money(sum(daySales, (i) => Math.max(i.balance, 0)))}</b></td><td></td></tr></tfoot>
          </table></div>
        ) : <Empty>No sales were recorded on this day.</Empty>}
      </Card>

      <Card title={`Money received on ${shortDate(d)}`} right={money(received)}>
        <div className="tw"><table className="stack-tbl">
          <thead><tr><th>Method</th><th className="num">Receipts</th><th className="num">Amount</th></tr></thead>
          <tbody>{byMethod.map((r) => <tr key={r.k}><td data-label="Method">{r.k}{r.k === 'Cash' ? <span className="muted small"> (into the shop till)</span> : ''}</td><td className="num" data-label="Receipts">{r.n}</td><td className="num" data-label="Amount">{money(r.v)}</td></tr>)}</tbody>
          <tfoot><tr><td><b>Total received</b></td><td className="num">{dayReceipts.length}</td><td className="num"><b>{money(received)}</b></td></tr></tfoot>
        </table></div>
        {dayReceipts.length > 0 && <details className="history"><summary>Show each receipt</summary>
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>What</th><th>Method</th><th>Entered by</th><th className="num">Amount</th></tr></thead>
            <tbody>{dayReceipts.map((m) => <tr key={m.id}><td data-label="What">{m.note}</td><td data-label="Method">{methodOf(m)}</td><td data-label="Entered by" className="muted">{m.by}</td><td className="num" data-label="Amount">{money(m.amount)}</td></tr>)}</tbody>
          </table></div></details>}
        <div className="muted small" style={{ marginTop: 8 }}>This includes money collected that day on older credit invoices, not only that day's sales.</div>
      </Card>

      <Card title="What customers owe us, as of now" right={owedBy.length ? money(sum(owedBy, (r) => r.owed)) : ''}>
        {owedBy.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Customer</th><th className="num">Open invoices</th><th className="num">Owes</th><th className="num">Overdue</th><th>Earliest due</th></tr></thead>
            <tbody>{owedBy.map((r) => <tr key={r.name}><td data-label="Customer">{r.name}</td><td className="num" data-label="Open invoices">{r.n}</td><td className="num" data-label="Owes"><b>{money(r.owed)}</b></td><td className={`num ${r.over ? 'bad' : ''}`} data-label="Overdue">{r.over ? money(r.over) : ''}</td><td data-label="Earliest due">{shortDate(r.next)}</td></tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="num">{sum(owedBy, (r) => r.n)}</td><td className="num"><b>{money(sum(owedBy, (r) => r.owed))}</b></td><td className="num">{money(sum(owedBy, (r) => r.over))}</td><td></td></tr></tfoot>
          </table></div>
        ) : <Empty>No customer owes anything right now.</Empty>}
      </Card>

      <Card title={`Purchases on ${shortDate(d)}`} right={dayBills.length ? money(sum(dayBills, (b) => b.amount)) : ''}>
        {dayBills.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Bill</th><th>Supplier</th><th>Their inv.</th><th>Due</th><th className="num">Amount</th><th className="num">Paid so far</th><th className="num">Balance</th></tr></thead>
            <tbody>{dayBills.map((b) => <tr key={b.id}><td data-label="Bill">{b.no}</td><td data-label="Supplier"><a className="linkbtn" href={'#/supplier/' + encodeURIComponent(b.supplier)}>{b.supplier}</a></td><td data-label="Their inv.">{b.supplierInv}</td><td data-label="Due">{shortDate(b.due)}</td><td className="num" data-label="Amount">{money(b.amount)}</td><td className="num" data-label="Paid so far">{money(b.paid)}</td><td className="num" data-label="Balance">{money(b.balance)}</td></tr>)}</tbody>
          </table></div>
        ) : <Empty>No supplier bills were entered on this day.</Empty>}
        {dayPays.length > 0 && <>
          <h3 style={{ fontSize: 14, margin: '16px 0 6px' }}>Paid to suppliers on this day</h3>
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>What</th><th>Paid from</th><th className="num">Amount</th></tr></thead>
            <tbody>{dayPays.map((m) => <tr key={m.id}><td data-label="What">{m.note}</td><td data-label="Paid from">{fromName(m.from)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td className="num" data-label="Amount">{money(m.amount)}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={2}><b>Total</b></td><td className="num"><b>{money(sum(dayPays, (m) => m.amount))}</b></td></tr></tfoot>
          </table></div></>}
      </Card>

      <Card title="What we owe suppliers, as of now" right={weOwe.length ? money(sum(weOwe, (r) => r.owed)) : ''}>
        {weOwe.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Supplier</th><th className="num">Open bills</th><th className="num">We owe</th><th className="num">Overdue</th><th>Next due</th></tr></thead>
            <tbody>{weOwe.map((r) => <tr key={r.name}><td data-label="Supplier"><a className="linkbtn invno" href={'#/supplier/' + encodeURIComponent(r.name)}>{r.name}</a></td><td className="num" data-label="Open bills">{r.n}</td><td className="num" data-label="We owe"><b>{money(r.owed)}</b></td><td className={`num ${r.over ? 'bad' : ''}`} data-label="Overdue">{r.over ? money(r.over) : ''}</td><td data-label="Next due">{shortDate(r.next)}</td></tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="num">{sum(weOwe, (r) => r.n)}</td><td className="num"><b>{money(sum(weOwe, (r) => r.owed))}</b></td><td className="num">{money(sum(weOwe, (r) => r.over))}</td><td></td></tr></tfoot>
          </table></div>
        ) : <Empty>We do not owe any supplier right now.</Empty>}
      </Card>

      <Card title="Expenses" right={`${shortDate(d)}, this week and this month`}>
        {cats.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Type</th>{periods.map(([l]) => <th key={l} className="num">{l}</th>)}</tr></thead>
            <tbody>{cats.map((c) => <tr key={c}><td>{c}</td>{catRow(c).map((v, k) => <td key={k} className="num" data-label={periods[k][0]}>{v ? money(v) : ''}</td>)}</tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td>{glance.map((g) => <td key={g.label} className="num"><b>{money(g.spent)}</b></td>)}</tr></tfoot>
          </table></div>
        ) : <Empty>No expenses this month up to this date.</Empty>}
        {dayExp.length > 0 && <>
          <h3 style={{ fontSize: 14, margin: '16px 0 6px' }}>Expenses on {shortDate(d)}</h3>
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>What</th><th>Type</th><th>Paid from</th><th className="num">Amount</th></tr></thead>
            <tbody>{dayExp.map((m) => <tr key={m.id}><td data-label="What">{m.note}</td><td data-label="Type">{catOf(m)}</td><td data-label="Paid from">{fromName(m.from)}</td><td className="num" data-label="Amount">{money(m.amount)}</td></tr>)}</tbody>
          </table></div></>}
      </Card>

      <Card title="Where the money is, right now" right={`All together ${money(allMoney)}`}>
        <div className="tiles">
          {acct.map(([l, v]) => <Tile key={l} small label={l} value={money(v)} />)}
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>These are today's balances. They do not change with the date chosen above.</div>
      </Card>
    </>
  )
}