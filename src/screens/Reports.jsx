import { useMemo, useState } from 'react'
import { invoicesView, billsView, aging, BUCKETS, periodBreakdown, financialPosition, cashInHand, balance, owedSummary } from '../lib/calc'
import { actions } from '../lib/data'
import { todayStr, monthStart, money, round2, showDate, shortDate } from '../lib/dates'
import { Card, Tabs, Tile, Field, KV, useResult, Pill } from '../components'
import { CATEGORIES } from './Expenses'

const Range = ({ from, to, setFrom, setTo }) => (
  <div className="row"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} /></div>
)

function Summary({ s, from, to }) {
  const inRange = (d) => d >= from && d <= to
  const inv = invoicesView(s), bil = billsView(s)
  const sales = round2(inv.filter((i) => inRange(i.date)).reduce((a, i) => a + i.amount, 0))
  const cashSales = round2(inv.filter((i) => inRange(i.date) && i.type !== 'Credit').reduce((a, i) => a + i.amount, 0))
  const purchases = round2(bil.filter((b) => inRange(b.date)).reduce((a, b) => a + b.amount, 0))
  const ex = CATEGORIES.map((c) => ({ c, v: round2(s.movements.filter((m) => m.to === 'expense' && inRange(m.date) && (m.category || 'Indirect') === c).reduce((a, m) => a + m.amount, 0)) }))
  const otherEx = round2(s.movements.filter((m) => m.to === 'expense' && inRange(m.date) && !CATEGORIES.includes(m.category || 'Indirect')).reduce((a, m) => a + m.amount, 0))
  const exTotal = round2(ex.reduce((a, x) => a + x.v, 0) + otherEx)
  const gross = round2(sales - purchases)
  const net = round2(gross - exTotal)
  const owed = owedSummary(s)
  return (
    <>
      <Card title="Profit and loss" right="Sales and purchases by invoice date; expenses by payment date, bank charges included">
        <KV rows={[['Sales', money(sales)], ['  of which cash and card', money(cashSales)], ['  of which credit', money(round2(sales - cashSales))], ['Purchases', money(purchases)], ['Gross margin', money(gross)], ...ex.map((x) => ['Expenses, ' + x.c, money(x.v)]), ...(otherEx ? [['Expenses, other', money(otherEx)]] : []), ['Total expenses', money(exTotal)], ['Net result', money(net), net < 0 ? 'bad' : 'ok']]} />
      </Card>
      <div className="cols2">
        <Card title="Cash position today"><KV rows={[['Shop till', money(balance(s, 'till'))], ['Yusuf', money(balance(s, 'ownerA'))], ['Hunaid', money(balance(s, 'ownerB'))], ['Cash in hand', money(cashInHand(s))], ['Bank', money(balance(s, 'bank'))], ['Total money', money(round2(cashInHand(s) + balance(s, 'bank')))]]} /></Card>
        <Card title="Receivables and payables today"><KV rows={[['Customers owe us', money(owed.receivable)], ['  of which overdue', money(owed.recOverdue)], ['We owe suppliers', money(owed.payable)], ['  of which overdue', money(owed.payOverdue)], ['Net', money(round2(owed.receivable - owed.payable))]]} /></Card>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }} data-noprint><button className="btn" onClick={() => window.print()}>Print this report</button></div>
    </>
  )
}

function Period({ s, from, to }) {
  const b = periodBreakdown(s, from, to)
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="tiles">
        <Tile label="Cash at start" value={money(b.open.cash)} /><Tile label="Cash at end" value={money(b.close.cash)} sub={`${money(b.totalCashIn)} in, ${money(b.totalCashOut)} out`} />
        <Tile kind="bank" label="Bank at start" value={money(b.open.bank)} /><Tile kind="bank" label="Bank at end" value={money(b.close.bank)} />
      </div>
      <div className="cols2">
        <Card title="Cash in" right={money(b.totalCashIn)}><KV rows={b.cashIn.map((g) => [g.label, money(g.total)])} /></Card>
        <Card title="Cash out" right={money(b.totalCashOut)}><KV rows={b.cashOut.map((g) => [g.label, money(g.total)])} /></Card>
        <Card title="Expenses by type"><KV rows={b.expenses.map((e) => [e.label, money(e.total)])} /></Card>
        <Card title="Bank by type"><div className="tw"><table><thead><tr><th>Type</th><th className="num">In</th><th className="num">Out</th></tr></thead><tbody>{b.bank.map((g) => <tr key={g.label}><td>{g.label}</td><td className="num">{money(g.inn)}</td><td className="num">{money(g.out)}</td></tr>)}</tbody></table></div></Card>
      </div>
      <button className="linkbtn" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} the day-by-day rows</button>
      {open && <Card title="Days in this period"><div className="tw"><table><thead><tr><th>Date</th><th className="num">Cash closing</th><th className="num">Bank closing</th><th className="num">Total</th></tr></thead><tbody>{b.days.slice(-370).map((d) => <tr key={d.date}><td>{shortDate(d.date)}</td><td className="num">{money(d.closeCash)}</td><td className="num">{money(d.closeBank)}</td><td className="num">{money(d.total)}</td></tr>)}</tbody></table></div></Card>}
    </>
  )
}

function Ageing({ s }) {
  const inv = useMemo(() => invoicesView(s).filter((i) => i.balance > 0.005), [s])
  const bil = useMemo(() => billsView(s).filter((b) => b.balance > 0.005), [s])
  const [bk, setBk] = useState('')
  const ai = aging(inv), ab = aging(bil)
  const list = (rows, who) => rows.filter((x) => !bk || x.bucket === bk).sort((a, b) => (a.due < b.due ? -1 : 1))
  return (
    <>
      <Card title="Ageing, what is owed by age" right="Pick a column to list what is in it">
        <div className="tw"><table><thead><tr><th></th>{BUCKETS.map((b) => <th key={b} className="num"><button className={`linkbtn ${bk === b ? 'on' : ''}`} onClick={() => setBk(bk === b ? '' : b)}>{b}</button></th>)}<th className="num">Total</th></tr></thead>
          <tbody><tr><td>Customers owe us</td>{BUCKETS.map((b) => <td key={b} className="num">{money(ai[b])}</td>)}<td className="num"><b>{money(round2(Object.values(ai).reduce((a, x) => a + x, 0)))}</b></td></tr>
            <tr><td>We owe suppliers</td>{BUCKETS.map((b) => <td key={b} className="num">{money(ab[b])}</td>)}<td className="num"><b>{money(round2(Object.values(ab).reduce((a, x) => a + x, 0)))}</b></td></tr></tbody></table></div>
      </Card>
      <Card title={`Customer invoices${bk ? ', ' + bk : ''}`}><div className="tw"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th className="num">Balance</th><th>Age</th></tr></thead><tbody>{list(inv).map((x) => <tr key={x.id}><td>{x.no}</td><td>{x.customer}</td><td>{showDate(x.due)}</td><td className="num">{money(x.balance)}</td><td>{x.bucket}</td></tr>)}</tbody></table></div></Card>
      <Card title={`Supplier bills${bk ? ', ' + bk : ''}`}><div className="tw"><table><thead><tr><th>Bill</th><th>Supplier</th><th>Due</th><th className="num">Balance</th><th>Age</th></tr></thead><tbody>{list(bil).map((x) => <tr key={x.id}><td>{x.no}</td><td>{x.supplier}</td><td>{showDate(x.due)}</td><td className="num">{money(x.balance)}</td><td>{x.bucket}</td></tr>)}</tbody></table></div></Card>
    </>
  )
}

function Position({ s }) {
  const res = useResult()
  const p = financialPosition(s)
  const st = s.settings || {}
  const [f, setF] = useState({ fp_personal_note: st.fp_personal_note || '', fp_personal_amount: st.fp_personal_amount || '', fp_unrec_note: st.fp_unrec_note || '', fp_unrec_amount: st.fp_unrec_amount || '' })
  const assets = round2(p.total + p.receivable)
  const liabilities = round2(p.payable + p.loanTotal)
  return (
    <>
      <Card title="Financial position today">
        <KV rows={[['Cash in hand', money(p.cash)], ['Bank', money(p.bank)], ['Receivables (' + p.recCount + ' invoices)', money(p.receivable)], ['Total assets counted', money(assets)], ['Payables (' + p.payCount + ' bills)', money(p.payable)], ['Loans, installments remaining', money(p.inst)], ['Loans, lump sum outstanding', money(p.lump)], ['  lump sum plus any contingent draw', money(p.lumpPlusContingent)], ['Total liabilities counted', money(liabilities)], ['Net position', money(round2(assets - liabilities)), assets - liabilities < 0 ? 'bad' : 'ok']]} />
      </Card>
      <Card title="Notes that sit beside the position" right="Shown for information. Not added to the figures above.">
        <div className="fgrid">
          <Field label="Personal items, description" id="fp-pn"><input id="fp-pn" value={f.fp_personal_note} onChange={(e) => setF({ ...f, fp_personal_note: e.target.value })} /></Field>
          <Field label="Amount" id="fp-pa"><input id="fp-pa" inputMode="decimal" value={f.fp_personal_amount} onChange={(e) => setF({ ...f, fp_personal_amount: e.target.value })} /></Field>
          <Field label="Unrecorded items, description" id="fp-un"><input id="fp-un" value={f.fp_unrec_note} onChange={(e) => setF({ ...f, fp_unrec_note: e.target.value })} /></Field>
          <Field label="Amount" id="fp-ua"><input id="fp-ua" inputMode="decimal" value={f.fp_unrec_amount} onChange={(e) => setF({ ...f, fp_unrec_amount: e.target.value })} /></Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}><button className="btn" onClick={async () => res(await actions.saveSettings(f), 'Saved.')}>Save notes</button></div>
      </Card>
    </>
  )
}

export default function Reports({ s }) {
  const t = todayStr()
  const [from, setFrom] = useState(monthStart(t))
  const [to, setTo] = useState(t)
  const [tab, setTab] = useState('summary')
  const ranged = tab === 'summary' || tab === 'period'
  return (
    <>
      <div className="topbar"><div><h1>Reports</h1><div className="muted">Summary, period breakdown, ageing and financial position</div></div>
        {ranged && <Range from={from} to={to} setFrom={setFrom} setTo={setTo} />}</div>
      <Tabs value={tab} onChange={setTab} options={[['summary', 'Summary and P&L'], ['period', 'Period breakdown'], ['ageing', 'Ageing'], ['position', 'Financial position']]} />
      <div style={{ height: 12 }} />
      {tab === 'summary' ? <Summary s={s} from={from} to={to} /> : tab === 'period' ? <Period s={s} from={from} to={to} /> : tab === 'ageing' ? <Ageing s={s} /> : <Position s={s} />}
    </>
  )
}
