import { useMemo, useState } from 'react'
import { invoicesView, billsView, balance, nameOf } from '../lib/calc'
import { todayStr, addDays, monthStart, money, round2, shortDate, showDate } from '../lib/dates'
import { Card, Tabs, Empty, StatusPill } from '../components'
import { isUnnamed } from '../lib/export'
import { PartyName } from '../party'

const sum = (a, f) => round2(a.reduce((x, y) => x + f(y), 0))
const within = (d, a, b) => d >= a && d <= b
const weekStart = (d) => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7))   // Monday
const methodOf = (m) => (m.to === 'till' ? 'Cash' : m.method === 'POS' ? 'Card (POS)' : m.method === 'Cheque' ? 'Cheque' : 'Bank transfer')
const METHODS = ['Cash', 'Card (POS)', 'Bank transfer', 'Cheque']
const catOf = (m) => (m.category || (/charge|fee/i.test(m.note || '') ? 'Bank charges' : 'Other'))

/** Everything about one day on one page, with the week and month to date and where all the money is right now. */
export default function DailyReport({ s, compact = false }) {
  const today = todayStr()
  const [date, setDate] = useState(today)
  const [tab, setTab] = useState('overview')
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

  const Sup = ({ name }) => <PartyName kind="supplier" name={name} />
  const Box = ({ children }) => <div className="tw dr-scroll">{children}</div>
  const totalOwedBy = sum(owedBy, (r) => r.owed), totalWeOwe = sum(weOwe, (r) => r.owed)
  const K = ({ label, value, sub, tone }) => <div className="dr-k"><span className="dr-kl">{label}</span><b className={`dr-kv ${tone || ''}`}>{value}</b>{sub && <span className="dr-ks">{sub}</span>}</div>

  const Overview = (
    <>
      <div className="dr-tiles">
        <K label="Sales" value={money(glance[0].sales)} sub={`${daySales.length} invoice${daySales.length === 1 ? '' : 's'}`} />
        <K label="Money received" value={money(received)} sub={`${dayReceipts.length} receipt${dayReceipts.length === 1 ? '' : 's'}`} />
        <K label="Paid to suppliers" value={money(glance[0].paid)} sub={`${dayPays.length} payment${dayPays.length === 1 ? '' : 's'}`} />
        <K label="Expenses" value={money(glance[0].spent)} sub={`${dayExp.length} entr${dayExp.length === 1 ? 'y' : 'ies'}`} />
      </div>
      <div className="dr-two">
        <Card title="Day, week and month" right={`Week from Mon ${shortDate(wk)}`}>
          <table className="dr-tbl">
            <thead><tr><th></th>{glance.map((g) => <th key={g.label} className="num">{g.label.replace(' to date', '')}</th>)}</tr></thead>
            <tbody>
              {[['Sales (after discounts)', 'sales'], ['Money received', 'received'], ['Purchases (bills)', 'purchases'], ['Paid to suppliers', 'paid'], ['Expenses', 'spent']].map(([l, k]) => (
                <tr key={k}><td>{l}</td>{glance.map((g) => <td key={g.label} className="num">{money(g[k])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Where the money is, right now" right={`Total ${money(allMoney)}`}>
          <table className="dr-tbl">
            <tbody>{acct.map(([l, v]) => <tr key={l}><td>{l}</td><td className="num"><b>{money(v)}</b></td></tr>)}</tbody>
            <tfoot><tr><td><b>All together</b></td><td className="num"><b>{money(allMoney)}</b></td></tr></tfoot>
          </table>
          <div className="muted small" style={{ marginTop: 6 }}>As of now, whatever date is chosen.</div>
        </Card>
      </div>
    </>
  )

  const SalesTab = (
    <div className="dr-two">
      <Card title={`Sales on ${shortDate(d)}`} right={daySales.length ? `${daySales.length} invoice${daySales.length === 1 ? '' : 's'}` : ''}>
        {daySales.length ? (
          <Box><table className="dr-tbl">
            <thead><tr><th>No.</th><th>Customer</th><th className="hide-sm">Type</th><th className="num">Amount</th><th className="num hide-sm">Disc.</th><th className="num">Owed</th></tr></thead>
            <tbody>{daySales.map((i) => (
              <tr key={i.id}><td>{i.no}</td><td><PartyName kind="customer" name={i.customer} /></td><td className="hide-sm">{i.type}</td>
                <td className="num">{money(i.amount)}</td><td className="num hide-sm">{i.discount ? money(i.discount) : ''}</td>
                <td className="num">{i.balance > 0.005 ? <b className="warnc">{money(i.balance)}</b> : <span className="ok">Paid</span>}</td></tr>))}</tbody>
            <tfoot><tr><td colSpan={2}><b>Total</b></td><td className="hide-sm"></td><td className="num"><b>{money(sum(daySales, (i) => i.amount))}</b></td><td className="num hide-sm">{money(sum(daySales, (i) => i.discount || 0))}</td><td className="num">{money(sum(daySales, (i) => Math.max(i.balance, 0)))}</td></tr></tfoot>
          </table></Box>
        ) : <Empty>No sales were recorded on this day.</Empty>}
      </Card>
      <Card title={`Money received on ${shortDate(d)}`} right={money(received)}>
        <table className="dr-tbl">
          <thead><tr><th>Method</th><th className="num">Receipts</th><th className="num">Amount</th></tr></thead>
          <tbody>{byMethod.map((r) => <tr key={r.k}><td>{r.k}{r.k === 'Cash' ? <span className="muted small"> (till)</span> : ''}</td><td className="num">{r.n}</td><td className="num">{money(r.v)}</td></tr>)}</tbody>
          <tfoot><tr><td><b>Total</b></td><td className="num">{dayReceipts.length}</td><td className="num"><b>{money(received)}</b></td></tr></tfoot>
        </table>
        {dayReceipts.length > 0 && <details className="history"><summary>Show each receipt</summary>
          <Box><table className="dr-tbl"><tbody>{dayReceipts.map((m) => <tr key={m.id}><td>{m.note}<div className="muted small">{methodOf(m)}</div></td><td className="num">{money(m.amount)}</td></tr>)}</tbody></table></Box></details>}
        <div className="muted small" style={{ marginTop: 6 }}>Includes collections that day on older credit invoices.</div>
      </Card>
    </div>
  )

  const CustomersTab = (
    <Card title="What customers owe us, as of now" right={owedBy.length ? money(totalOwedBy) : ''}>
      {owedBy.length ? (
        <Box><table className="dr-tbl">
          <thead><tr><th>Customer</th><th className="num hide-sm">Invoices</th><th className="num">Owes</th><th className="num">Overdue</th><th className="hide-sm">Earliest due</th></tr></thead>
          <tbody>{owedBy.map((r) => <tr key={r.name}><td><PartyName kind="customer" name={r.name} /></td><td className="num hide-sm">{r.n}</td><td className="num"><b>{money(r.owed)}</b></td><td className={`num ${r.over ? 'bad' : ''}`}>{r.over ? money(r.over) : ''}</td><td className="hide-sm">{shortDate(r.next)}</td></tr>)}</tbody>
          <tfoot><tr><td><b>Total</b></td><td className="num hide-sm">{sum(owedBy, (r) => r.n)}</td><td className="num"><b>{money(totalOwedBy)}</b></td><td className="num">{money(sum(owedBy, (r) => r.over))}</td><td className="hide-sm"></td></tr></tfoot>
        </table></Box>
      ) : <Empty>No customer owes anything right now.</Empty>}
    </Card>
  )

  const SuppliersTab = (
    <div className="dr-two">
      <Card title="What we owe suppliers, as of now" right={weOwe.length ? money(totalWeOwe) : ''}>
        {weOwe.length ? (
          <Box><table className="dr-tbl">
            <thead><tr><th>Supplier</th><th className="num">We owe</th><th className="num">Overdue</th><th className="hide-sm">Next due</th></tr></thead>
            <tbody>{weOwe.map((r) => <tr key={r.name}><td><Sup name={r.name} /></td><td className="num"><b>{money(r.owed)}</b></td><td className={`num ${r.over ? 'bad' : ''}`}>{r.over ? money(r.over) : ''}</td><td className="hide-sm">{shortDate(r.next)}</td></tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="num"><b>{money(totalWeOwe)}</b></td><td className="num">{money(sum(weOwe, (r) => r.over))}</td><td className="hide-sm"></td></tr></tfoot>
          </table></Box>
        ) : <Empty>We do not owe any supplier right now.</Empty>}
      </Card>
      <Card title={`Purchases on ${shortDate(d)}`} right={dayBills.length ? money(sum(dayBills, (b) => b.amount)) : ''}>
        {dayBills.length ? (
          <Box><table className="dr-tbl">
            <thead><tr><th>Bill</th><th>Supplier</th><th className="num">Amount</th><th className="num">Balance</th></tr></thead>
            <tbody>{dayBills.map((b) => <tr key={b.id}><td>{b.no}</td><td><Sup name={b.supplier} /></td><td className="num">{money(b.amount)}</td><td className="num">{money(b.balance)}</td></tr>)}</tbody>
          </table></Box>
        ) : <Empty>No supplier bills were entered on this day.</Empty>}
        <h3 className="dr-h3">Paid to suppliers that day</h3>
        {dayPays.length ? (
          <Box><table className="dr-tbl">
            <tbody>{dayPays.map((m) => <tr key={m.id}><td>{m.note}<div className="muted small">{m.kind === 'import' ? 'Earlier payment (before the system)' : fromName(m.from)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</div></td><td className="num">{money(m.amount)}</td></tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="num"><b>{money(sum(dayPays, (m) => m.amount))}</b></td></tr></tfoot>
          </table></Box>
        ) : <div className="muted small">No payments to suppliers on this day.</div>}
      </Card>
    </div>
  )

  const ExpensesTab = (
    <div className="dr-two">
      <Card title="Expenses by type" right="Day, week and month">
        {cats.length ? (
          <table className="dr-tbl">
            <thead><tr><th>Type</th>{periods.map(([l]) => <th key={l} className="num">{l.replace(' to date', '')}</th>)}</tr></thead>
            <tbody>{cats.map((c) => <tr key={c}><td>{c}</td>{catRow(c).map((v, k) => <td key={k} className="num">{v ? money(v) : ''}</td>)}</tr>)}</tbody>
            <tfoot><tr><td><b>Total</b></td>{glance.map((g) => <td key={g.label} className="num"><b>{money(g.spent)}</b></td>)}</tr></tfoot>
          </table>
        ) : <Empty>No expenses this month up to this date.</Empty>}
      </Card>
      <Card title={`Expenses on ${shortDate(d)}`} right={dayExp.length ? money(glance[0].spent) : ''}>
        {dayExp.length ? (
          <Box><table className="dr-tbl">
            <tbody>{dayExp.map((m) => <tr key={m.id}><td>{m.note}<div className="muted small">{catOf(m)}, from {fromName(m.from)}</div></td><td className="num">{money(m.amount)}</td></tr>)}</tbody>
          </table></Box>
        ) : <Empty>No expenses on this day.</Empty>}
      </Card>
    </div>
  )

  return (
    <>
      <div className="topbar">
        <div><h1>Daily report</h1><div className="muted">{showDate(d)}{d === today ? ' (today)' : ''}</div></div>
        <div className="row dr-nav">
          <button type="button" className="btn sm" onClick={() => setDate(addDays(d, -1))} aria-label="Previous day">‹</button>
          <input type="date" aria-label="Report date" value={d} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ width: 150 }} />
          <button type="button" className="btn sm" onClick={() => setDate(addDays(d, 1))} disabled={d >= today} aria-label="Next day">›</button>
          {d !== today && <button type="button" className="btn sm" onClick={() => setDate(today)}>Today</button>}
          {!compact && <button type="button" className="btn sm" onClick={() => window.print()}>Print</button>}
        </div>
      </div>
      <div className="dr-tabs"><Tabs value={tab} onChange={setTab} options={[
        ['overview', 'Overview'], ['sales', `Sales (${daySales.length})`], ['customers', `Customers owe`], ['suppliers', 'Suppliers'], ['expenses', 'Expenses'],
      ]} /></div>
      {tab === 'overview' ? Overview : tab === 'sales' ? SalesTab : tab === 'customers' ? CustomersTab : tab === 'suppliers' ? SuppliersTab : ExpensesTab}
    </>
  )
}