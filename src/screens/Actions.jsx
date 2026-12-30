import { actionLists } from '../lib/calc'
import { money, round2, showDate, todayStr } from '../lib/dates'
import { Card, Pill } from '../components'
import { PartyName } from '../party'

const sum = (rows, k = 'balance') => round2(rows.reduce((a, x) => a + (x[k] || 0), 0))
const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

function Summary({ id, label, count, amount, tone, nothing }) {
  const has = count > 0
  return (
    <button type="button" className={`tile sm link ${has ? tone : ''}`} onClick={() => has && jump(id)} disabled={!has} aria-label={`${label}: ${has ? `${count} item(s), ${money(amount)}` : 'nothing'}`}>
      <div className="lab">{label}</div>
      <div className="val">{has ? money(amount) : '0'}</div>
      <div className="sub">{has ? `${count} item(s), tap to see` : nothing}</div>
    </button>
  )
}

function Section({ id, tone, title, total, count, cta, children }) {
  return (
    <section id={id} className={`card act ${tone}`}>
      <div className="head">
        <h2>{title} <span className="muted small">({count})</span></h2>
        <div className="row" style={{ gap: 12 }}><b className="num">{money(total)}</b>{cta}</div>
      </div>
      {children}
    </section>
  )
}

const Invoices = ({ rows, kind, showOver }) => (
  <div className="tw"><table>
    <thead><tr><th>{kind === 'inv' ? 'Invoice' : 'Bill'}</th><th>{kind === 'inv' ? 'Customer' : 'Supplier'}</th><th>Due</th>{showOver && <th>How late</th>}<th className="num">Balance</th></tr></thead>
    <tbody>{rows.map((x) => (
      <tr key={x.id}><td>{x.no}</td><td><PartyName kind={kind === 'inv' ? 'customer' : 'supplier'} name={x.customer || x.supplier} /></td><td>{showDate(x.due)}</td>
        {showOver && <td><Pill kind={x.daysOver > 30 ? 'bad' : 'warn'}>{x.daysOver} day{x.daysOver === 1 ? '' : 's'}</Pill></td>}
        <td className="num"><b>{money(x.balance)}</b></td></tr>
    ))}</tbody>
  </table></div>
)

export default function Actions({ s }) {
  const a = actionLists(s)
  const byLate = (rows) => [...rows].sort((x, y) => (y.daysOver || 0) - (x.daysOver || 0))
  const loansTotal = sum(a.loans, 'amount'), pdcTotal = sum(a.pdc)
  const S = [
    { id: 'a-oc', tone: 'bad', label: 'Customers overdue', rows: a.overdueInv, nothing: 'None overdue' },
    { id: 'a-os', tone: 'bad', label: 'Suppliers overdue', rows: a.overdueBills, nothing: 'None overdue' },
    { id: 'a-ln', tone: 'bad', label: 'Loan installments', rows: a.loans, nothing: 'None due', k: 'amount' },
    { id: 'a-pd', tone: 'warn', label: 'Cheques clearing', rows: a.pdc, nothing: 'None this week' },
    { id: 'a-dc', tone: 'warn', label: 'To collect, 7 days', rows: a.soonInv, nothing: 'None due' },
    { id: 'a-ds', tone: 'warn', label: 'To pay, 7 days', rows: a.soonBills, nothing: 'None due' },
  ]
  const total = S.reduce((n, x) => n + x.rows.length, 0)
  const quiet = S.filter((x) => !x.rows.length).map((x) => x.label.toLowerCase())
  return (
    <>
      <div className="topbar"><div><h1>Action items</h1><div className="muted">What needs attention today, {showDate(todayStr())}</div></div></div>

      {total === 0 ? (
        <div className="allclear"><b>All clear.</b> No overdue customers or suppliers, nothing falling due in the next 7 days, no cheques clearing and no loan installments to pay.</div>
      ) : (
        <>
          <div className="tiles">{S.map((x) => <Summary key={x.id} id={x.id} label={x.label} tone={x.tone} count={x.rows.length} amount={sum(x.rows, x.k)} nothing={x.nothing} />)}</div>
          <div className="stack" style={{ marginTop: 16 }}>
            {a.overdueInv.length > 0 && <Section id="a-oc" tone="bad" title="Customers who are overdue" count={a.overdueInv.length} total={sum(a.overdueInv)} cta={<a className="btn sm" href="#/sales">Receive a payment</a>}><Invoices rows={byLate(a.overdueInv)} kind="inv" showOver /></Section>}
            {a.overdueBills.length > 0 && <Section id="a-os" tone="bad" title="Suppliers we are overdue with" count={a.overdueBills.length} total={sum(a.overdueBills)} cta={<a className="btn sm" href="#/purchases">Pay a supplier</a>}><Invoices rows={byLate(a.overdueBills)} kind="bill" showOver /></Section>}
            {a.loans.length > 0 && (
              <Section id="a-ln" tone="bad" title="Loan installments due or overdue" count={a.loans.length} total={loansTotal} cta={<a className="btn sm" href="#/loans">Open loans</a>}>
                <div className="tw"><table><thead><tr><th>Loan</th><th>Item</th><th>Due</th><th>Status</th><th className="num">Amount</th></tr></thead>
                  <tbody>{a.loans.map((x, i) => <tr key={i}><td>{x.loan}</td><td>{x.label}</td><td>{showDate(x.due)}</td><td>{x.status === 'OVERDUE' ? <Pill kind="bad">Overdue</Pill> : <Pill kind="warn">Due soon</Pill>}</td><td className="num"><b>{money(x.amount)}</b></td></tr>)}</tbody></table></div>
              </Section>
            )}
            {a.pdc.length > 0 && (
              <Section id="a-pd" tone="warn" title="Post-dated cheques clearing within 7 days" count={a.pdc.length} total={pdcTotal} cta={<a className="btn sm" href="#/bank">Open bank</a>}>
                <div className="tw"><table><thead><tr><th>Bill</th><th>Supplier</th><th>Clears on</th><th className="num">Amount</th></tr></thead>
                  <tbody>{a.pdc.map((x) => <tr key={x.id}><td>{x.no}{x.cheque ? <div className="muted small">Cheque {x.cheque.no}</div> : null}</td><td><PartyName kind="supplier" name={x.supplier} /></td><td>{showDate(x.pdcDate)}</td><td className="num"><b>{money(x.balance)}</b></td></tr>)}</tbody></table></div>
                <div className="muted small" style={{ marginTop: 8 }}>Keep enough in the bank to cover these.</div>
              </Section>
            )}
            {a.soonInv.length > 0 && <Section id="a-dc" tone="warn" title="Customer payments due in the next 7 days" count={a.soonInv.length} total={sum(a.soonInv)} cta={<a className="btn sm" href="#/sales">Receive a payment</a>}><Invoices rows={a.soonInv} kind="inv" /></Section>}
            {a.soonBills.length > 0 && <Section id="a-ds" tone="warn" title="Supplier payments due in the next 7 days" count={a.soonBills.length} total={sum(a.soonBills)} cta={<a className="btn sm" href="#/purchases">Pay a supplier</a>}><Invoices rows={a.soonBills} kind="bill" /></Section>}
          </div>
          {quiet.length > 0 && <div className="muted small" style={{ marginTop: 14 }}>Nothing to do for: {quiet.join(', ')}.</div>}
        </>
      )}
    </>
  )
}