import { useMemo, useState } from 'react'
import { billsView, nameOf } from '../lib/calc'
import { todayStr, money, shortDate, round2, diffDays } from '../lib/dates'
import { Card, Tile, StatusPill, Empty, EntryActions, ExportButton } from '../components'
import { exactName, normName, uniqueNames } from '../lib/names'
import { BillPanel, PayBills } from './Purchases'
import { ChequesCard, ChequeTag } from './Cheques'
import { PartyDetails } from '../party'

const dayText = (d) => (d < 0 ? `${-d} day${d === -1 ? '' : 's'} overdue` : d === 0 ? 'Due today' : `In ${d} day${d === 1 ? '' : 's'}`)

/** One supplier on one page: what is owed bill by bill, the next payment, every payment made, and a way to pay bills right here. */
export default function Supplier({ s, param, go }) {
  const [openId, setOpenId] = useState(null)
  const wanted = decodeURIComponent(param || '')
  const all = useMemo(() => billsView(s), [s])
  const name = exactName(wanted, uniqueNames(all.map((b) => b.supplier))) || ''
  const bills = useMemo(() => all.filter((b) => normName(b.supplier) === normName(name)), [all, name])
  const t = todayStr()

  const ids = new Set(bills.map((b) => b.id))
  const payments = useMemo(() => s.movements
    .filter((m) => (m.alloc || []).some((a) => a.type === 'bill' && ids.has(a.id)))
    .map((m) => ({ ...m, mine: (m.alloc || []).filter((a) => a.type === 'bill' && ids.has(a.id)) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)), [s, bills])  // eslint-disable-line

  if (!name) {
    return (
      <>
        <div className="topbar"><div><h1>Supplier not found</h1><div className="muted">There is no supplier called "{wanted}"</div></div><a className="btn" href="#/purchases">All purchases</a></div>
        <Card><Empty>Check the spelling, or pick the supplier from the list on the Purchases page.</Empty></Card>
      </>
    )
  }

  const open = bills.filter((b) => b.balance > 0.005).sort((a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true }) || a.id - b.id)
  const closed = bills.filter((b) => b.balance <= 0.005)
  const sum = (a, f) => round2(a.reduce((x, y) => x + f(y), 0))
  const totalDue = sum(open, (b) => b.balance)
  const overdue = sum(open.filter((b) => b.status === 'Overdue'), (b) => b.balance)
  const next = open[0]
  const nextDays = next ? diffDays(next.due, t) : 0
  const in7 = sum(open.filter((b) => diffDays(b.due, t) >= 0 && diffDays(b.due, t) <= 7), (b) => b.balance)
  const billed = sum(bills, (b) => b.amount), paid = sum(bills, (b) => b.paid), disc = sum(bills, (b) => b.discount || 0)
  const last = payments[0]
  const terms = bills.length ? Math.round(bills.reduce((a, b) => a + (b.terms || 0), 0) / bills.length) : 0
  const billNo = Object.fromEntries(bills.map((b) => [b.id, b.no]))
  const fromName = (k) => ({ bank: 'Bank', till: 'Shop till', ownerA: 'Yusuf (carried cash)', ownerB: 'Hunaid (carried cash)' }[k] || nameOf(k))
  const srcName = (m) => (m.kind === 'import' ? 'Earlier payment (before the system)' : fromName(m.from))

  // Statement: bills and payments in date order with a running balance of what we owe him.
  const ledger = [
    ...bills.map((b) => ({ d: b.date, k: 0, id: b.id, text: `Bill ${b.no}${b.supplierInv ? ` (their inv. ${b.supplierInv})` : ''}`, plus: b.amount })),
    ...bills.filter((b) => b.discount).map((b) => ({ d: b.discountDate || b.date, k: 1, id: b.id, text: `Discount on bill ${b.no}`, minus: b.discount })),
    ...payments.map((m) => ({ d: m.date, k: 2, id: m.id, text: `Payment from ${srcName(m)}${m.method ? ` (${m.method})` : ''}, bill${m.mine.length > 1 ? 's' : ''} ${m.mine.map((a) => billNo[a.id]).join(', ')}`, minus: round2(m.mine.reduce((x, a) => x + a.amount, 0)) })),
  ].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.k - b.k || a.id - b.id))
  let run = 0
  const rows = ledger.map((r) => { run = round2(run + (r.plus || 0) - (r.minus || 0)); return { ...r, run } })

  const billRow = (b, showDays) => (
    <tr key={b.id}>
      <td data-label="Bill"><button type="button" className="linkbtn invno" onClick={() => setOpenId(b.id)} aria-label={`Open bill ${b.no}`}>{b.no}</button></td>
      <td data-label="Their inv.">{b.supplierInv || <span className="muted">-</span>}</td>
      <td data-label="Bill date">{shortDate(b.date)}</td>
      <td data-label="Terms">{b.terms ? `${b.terms} days` : 'Immediate'}</td>
      <td data-label="Due">{shortDate(b.due)}<ChequeTag b={b} /></td>
      {showDays && <td data-label="When" className={diffDays(b.due, t) < 0 ? 'bad' : ''}>{dayText(diffDays(b.due, t))}</td>}
      <td className="num" data-label="Amount">{money(b.amount)}</td>
      <td className="num" data-label="Discount">{b.discount ? money(b.discount) : ''}</td>
      <td className="num" data-label="Paid">{money(b.paid)}</td>
      <td className="num" data-label="Balance"><b>{money(b.balance)}</b></td>
      <td data-label="Status"><StatusPill status={b.status} /></td>
      <td data-label="Remarks" className="muted">{b.remarks}</td>
    </tr>
  )
  const head = (days) => <thead><tr><th>Bill</th><th>Their inv.</th><th>Bill date</th><th>Terms</th><th>Due</th>{days && <th>When</th>}<th className="num">Amount</th><th className="num">Discount</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th><th>Remarks</th></tr></thead>

  return (
    <>
      <div className="topbar">
        <div><h1>{name}</h1><div className="muted">Supplier since {shortDate(bills.reduce((a, b) => (b.date < a ? b.date : a), bills[0].date))} · {bills.length} bill{bills.length === 1 ? '' : 's'} · {last ? `last payment ${shortDate(last.date)}` : 'no payment made yet'}</div></div>
        <div className="row"><a className="btn" href="#/purchases">All purchases</a>
          <ExportButton name={`supplier-${name}`} rows={bills} columns={[['Bill', (b) => b.no], ['Their invoice', (b) => b.supplierInv], ['Bill date', (b) => b.date], ['Terms', (b) => b.terms], ['Due', (b) => b.due], ['Amount', (b) => b.amount], ['Discount', (b) => b.discount || 0], ['Paid', (b) => b.paid], ['Balance', (b) => b.balance], ['Status', (b) => b.status], ['Remarks', (b) => b.remarks]]} /></div>
      </div>

      <div className="tiles">
        <Tile label="Total due to him" value={money(totalDue)} sub={open.length ? `Across ${open.length} open bill${open.length === 1 ? '' : 's'}` : 'Nothing owed'} subClass={totalDue ? 'warnc' : 'ok'} />
        <Tile label="Overdue" value={money(overdue)} sub={overdue ? 'Pay or agree a new date' : 'Nothing overdue'} subClass={overdue ? 'bad' : 'ok'} />
        <Tile label="Next payment" value={next ? shortDate(next.due) : 'None'} sub={next ? `${dayText(nextDays)} · bill ${next.no} · ${money(next.balance)}${next.cheque ? ` · cheque ${next.cheque.no}` : ''}` : 'No open bills'} subClass={next && nextDays < 0 ? 'bad' : ''} />
        <Tile label="Due in next 7 days" value={money(in7)} sub="Not counting overdue" />
      </div>
      <div className="tiles" style={{ marginTop: 12 }}>
        <Tile small label="Total billed" value={money(billed)} />
        <Tile small label="Paid so far" value={money(paid)} sub={`${payments.length} payment${payments.length === 1 ? '' : 's'}`} />
        <Tile small label="Discounts received" value={money(disc)} />
        <Tile small label="Usual terms" value={terms ? `${terms} days` : 'Immediate'} />
      </div>

      <Card title="Supplier details"><PartyDetails s={s} kind="supplier" name={name} onRenamed={(n) => go('supplier/' + encodeURIComponent(n))} /></Card>

      {open.length > 0 && <PayBills s={s} supplier={name} title={`Pay ${name}, bill by bill`} />}
      <ChequesCard s={s} supplier={name} />

      <Card title="Open bills, earliest due first" right={open.length ? `${open.length} bill${open.length === 1 ? '' : 's'}, ${money(totalDue)}` : ''}>
        {open.length ? (
          <div className="tw"><table className="stack-tbl">
            {head(true)}
            <tbody>{open.map((b) => billRow(b, true))}</tbody>
            <tfoot><tr><td colSpan={6}><b>Total</b></td><td className="num">{money(sum(open, (b) => b.amount))}</td><td className="num">{money(sum(open, (b) => b.discount || 0))}</td><td className="num">{money(sum(open, (b) => b.paid))}</td><td className="num"><b>{money(totalDue)}</b></td><td colSpan={2}></td></tr></tfoot>
          </table></div>
        ) : <Empty>Nothing is owed to {name} right now.</Empty>}
      </Card>

      <Card title="Payments made" right={payments.length ? `${money(paid)} in ${payments.length} payment${payments.length === 1 ? '' : 's'}` : ''}>
        {payments.length ? (
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Date</th><th>Paid from</th><th>Method</th><th>Settled bills</th><th>Entered by</th><th className="num">Amount</th><th></th></tr></thead>
            <tbody>{payments.map((m) => (
              <tr key={m.id}>
                <td data-label="Date">{shortDate(m.date)}</td>
                <td data-label="Paid from">{srcName(m)}</td>
                <td data-label="Method">{m.method || ''}</td>
                <td data-label="Settled bills">{m.mine.map((a) => <div key={a.id}>Bill {billNo[a.id]}: {money(a.amount)}</div>)}</td>
                <td data-label="Entered by" className="muted">{m.by}</td>
                <td className="num" data-label="Amount"><b>{money(round2(m.mine.reduce((x, a) => x + a.amount, 0)))}</b></td>
                <td><EntryActions s={s} entry={m} /></td>
              </tr>))}</tbody>
          </table></div>
        ) : <Empty>No payment has been made to {name} yet.</Empty>}
      </Card>

      {closed.length > 0 && (
        <Card title="Paid bills" right={`${closed.length} settled`}>
          <details className="history"><summary>Show the {closed.length} settled bill{closed.length === 1 ? '' : 's'}</summary>
            <div className="tw"><table className="stack-tbl">{head(false)}<tbody>{closed.map((b) => billRow(b, false))}</tbody></table></div>
          </details>
        </Card>
      )}

      <Card title="Account statement" right="Every bill and payment with the running balance">
        <details className="history"><summary>Show the full statement ({rows.length} entries)</summary>
          <div className="tw"><table className="stack-tbl">
            <thead><tr><th>Date</th><th>What</th><th className="num">Billed to us</th><th className="num">Paid / discount</th><th className="num">We owe</th></tr></thead>
            <tbody>{rows.map((r, k) => <tr key={k}><td data-label="Date">{shortDate(r.d)}</td><td data-label="What">{r.text}</td><td className="num" data-label="Billed to us">{r.plus ? money(r.plus) : ''}</td><td className="num" data-label="Paid / discount">{r.minus ? money(r.minus) : ''}</td><td className="num" data-label="We owe">{money(r.run)}</td></tr>)}</tbody>
          </table></div>
        </details>
      </Card>
      {openId != null && <BillPanel s={s} id={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}