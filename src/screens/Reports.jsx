import { useMemo, useState } from 'react'
import { invoicesView, billsView, aging, BUCKETS, periodBreakdown, financialPosition, cashInHand, balance, owedSummary } from '../lib/calc'
import { actions } from '../lib/data'
import { todayStr, monthStart, money, round2, showDate, shortDate } from '../lib/dates'
import { Card, Tabs, Tile, Field, KV, useResult, Pill } from '../components'
import { CATEGORIES } from './Expenses'
import { PartyName } from '../party'

const Range = ({ from, to, setFrom, setTo }) => (
  <div className="row"><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} /><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} /></div>
)


const pct = (v, max) => (max > 0 ? Math.max(0, Math.min(100, (Math.abs(v) / max) * 100)) : 0)

/** One label, a proportional bar and the figure. */
const BarRow = ({ label, value, max, tone = 'cash', strong, muted }) => (
  <div className={`brow ${strong ? 'strong' : ''} ${muted ? 'sub' : ''}`}>
    <span className="bl">{label}</span>
    <span className="btrack"><span className={`bfill ${tone}`} style={{ width: pct(value, max) + '%' }} /></span>
    <b className="num bv">{money(value)}</b>
  </div>
)

/** A single bar split into coloured parts, with a legend underneath. */
const Stack = ({ parts }) => {
  const total = parts.reduce((a, p) => a + Math.max(0, p.v), 0)
  return (
    <div className="stack">
      <div className="strack" role="img" aria-label={parts.map((p) => `${p.l} ${money(p.v)}`).join(', ')}>
        {total > 0 && parts.filter((p) => p.v > 0).map((p) => <span key={p.l} className={`sfill ${p.tone}`} style={{ width: (p.v / total) * 100 + '%' }} />)}
      </div>
      <div className="slegend">{parts.map((p) => <span key={p.l}><i className={`dot ${p.tone}`} />{p.l} <b className="num">{money(p.v)}</b></span>)}</div>
    </div>
  )
}

const Delta = ({ from, to }) => {
  const d = round2(to - from)
  if (Math.abs(d) < 0.005) return <span className="delta flat">No change</span>
  return <span className={`delta ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? '▲' : '▼'} {money(Math.abs(d))}</span>
}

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
  const maxPl = Math.max(sales, purchases, exTotal, 1)
  const maxEx = Math.max(...ex.map((x) => x.v), otherEx, 1)
  const margin = sales > 0 ? Math.round((net / sales) * 100) : null
  return (
    <>
      <div className="tiles">
        <Tile kind="cash" label="Sales" value={money(sales)} sub={`${money(cashSales)} cash and card, ${money(round2(sales - cashSales))} credit`} />
        <Tile kind="bank" label="Purchases" value={money(purchases)} />
        <Tile label="Gross margin" value={money(gross)} sub={sales > 0 ? `${Math.round((gross / sales) * 100)}% of sales` : ''} subClass={gross < 0 ? 'bad' : ''} />
        <Tile kind={net < 0 ? 'neg' : 'pos'} label="Net result" value={money(net)} sub={margin === null ? '' : `${margin}% of sales`} subClass={net < 0 ? 'bad' : ''} />
      </div>
      <div className="cols2">
        <Card title="Profit and loss" right="Sales and purchases by invoice date, expenses by payment date, bank charges included">
          <div className="pl">
            <BarRow label="Sales" value={sales} max={maxPl} tone="cash" strong />
            <BarRow label="Cash and card" value={cashSales} max={maxPl} tone="cash" muted />
            <BarRow label="Credit" value={round2(sales - cashSales)} max={maxPl} tone="cash" muted />
            <BarRow label="Purchases" value={purchases} max={maxPl} tone="bank" strong />
            <div className="plsum"><span>Gross margin</span><b className={`num ${gross < 0 ? 'bad' : ''}`}>{money(gross)}</b></div>
            <BarRow label="Total expenses" value={exTotal} max={maxPl} tone="warn" strong />
            <div className="plsum total"><span>Net result</span><b className={`num ${net < 0 ? 'bad' : 'ok'}`}>{money(net)}</b></div>
          </div>
        </Card>
        <Card title="Expenses by type" right={money(exTotal)}>
          {exTotal === 0 ? <div className="muted">No expenses in this period.</div> : (
            <div className="pl">
              {ex.filter((x) => x.v > 0).map((x) => <BarRow key={x.c} label={x.c} value={x.v} max={maxEx} tone="warn" />)}
              {otherEx > 0 && <BarRow label="Other" value={otherEx} max={maxEx} tone="warn" />}
            </div>
          )}
        </Card>
      </div>
      <div className="cols2">
        <Card title="Cash position today" right={money(round2(cashInHand(s) + balance(s, 'bank')))}>
          <Stack parts={[{ l: 'Shop till', v: balance(s, 'till'), tone: 'cash' }, { l: 'Yusuf', v: balance(s, 'ownerA'), tone: 'warn' }, { l: 'Hunaid', v: balance(s, 'ownerB'), tone: 'amber' }, { l: 'Bank', v: balance(s, 'bank'), tone: 'bank' }]} />
          <KV rows={[['Cash in hand', money(cashInHand(s))], ['Bank', money(balance(s, 'bank'))], ['Total money', money(round2(cashInHand(s) + balance(s, 'bank')))]]} />
        </Card>
        <Card title="Receivables and payables today">
          <div className="pl">
            <BarRow label="Customers owe us" value={owed.receivable} max={Math.max(owed.receivable, owed.payable, 1)} tone="cash" strong />
            <BarRow label="Overdue" value={owed.recOverdue} max={Math.max(owed.receivable, owed.payable, 1)} tone="bad" muted />
            <BarRow label="We owe suppliers" value={owed.payable} max={Math.max(owed.receivable, owed.payable, 1)} tone="bank" strong />
            <BarRow label="Overdue" value={owed.payOverdue} max={Math.max(owed.receivable, owed.payable, 1)} tone="bad" muted />
            <div className="plsum total"><span>Net</span><b className="num">{money(round2(owed.receivable - owed.payable))}</b></div>
          </div>
        </Card>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }} data-noprint><button className="btn" onClick={() => window.print()}>Print this report</button></div>
    </>
  )
}

function Period({ s, from, to }) {
  const b = periodBreakdown(s, from, to)
  const [open, setOpen] = useState(false)
  const mi = Math.max(b.totalCashIn, b.totalCashOut, 1)
  const mx = Math.max(...b.expenses.map((e) => e.total), 1)
  return (
    <>
      <div className="tiles">
        <Tile kind="cash" label="Cash at end" value={money(b.close.cash)} sub={<><Delta from={b.open.cash} to={b.close.cash} /> since {money(b.open.cash)} at start</>} />
        <Tile kind="bank" label="Bank at end" value={money(b.close.bank)} sub={<><Delta from={b.open.bank} to={b.close.bank} /> since {money(b.open.bank)} at start</>} />
        <Tile label="Cash in" value={money(b.totalCashIn)} />
        <Tile label="Cash out" value={money(b.totalCashOut)} />
      </div>
      <div className="cols2">
        <Card title="Cash in" right={money(b.totalCashIn)}><div className="pl">{b.cashIn.map((g) => <BarRow key={g.label} label={g.label} value={g.total} max={mi} tone="cash" />)}</div></Card>
        <Card title="Cash out" right={money(b.totalCashOut)}><div className="pl">{b.cashOut.map((g) => <BarRow key={g.label} label={g.label} value={g.total} max={mi} tone="warn" />)}</div></Card>
        <Card title="Expenses by type"><div className="pl">{b.expenses.map((e) => <BarRow key={e.label} label={e.label} value={e.total} max={mx} tone="warn" />)}</div></Card>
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
  const totI = round2(Object.values(ai).reduce((x, y) => x + y, 0)), totB = round2(Object.values(ab).reduce((x, y) => x + y, 0))
  const tones = ['cash', 'amber', 'warn', 'bad', 'dark']
  const mxB = Math.max(...BUCKETS.map((k) => Math.max(ai[k], ab[k])), 1)
  const Who = ({ title, data, total }) => (
    <Card title={title} right={money(total)}>
      <div className="pl">{BUCKETS.map((k, i) => (
        <button key={k} className={`brow btn-row ${bk === k ? 'on' : ''}`} onClick={() => setBk(bk === k ? '' : k)} aria-pressed={bk === k}>
          <span className="bl">{k}</span><span className="btrack"><span className={`bfill ${tones[i]}`} style={{ width: pct(data[k], mxB) + '%' }} /></span><b className="num bv">{money(data[k])}</b>
        </button>))}</div>
    </Card>
  )
  return (
    <>
      <div className="cols2">
        <Who title="Customers owe us" data={ai} total={totI} />
        <Who title="We owe suppliers" data={ab} total={totB} />
      </div>
      <div className="muted" style={{ fontSize: 13 }}>{bk ? <>Showing <b>{bk}</b>. <button className="linkbtn" onClick={() => setBk('')}>Show all ages</button></> : 'Pick an age to list the invoices and bills in it.'}</div>
      <Card title={`Customer invoices${bk ? ', ' + bk : ''}`}>{list(inv).length === 0 ? <div className="muted">Nothing here.</div> : <div className="tw"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Due</th><th className="num">Balance</th><th>Age</th></tr></thead><tbody>{list(inv).map((x) => <tr key={x.id}><td>{x.no}</td><td><PartyName kind="customer" name={x.customer} /></td><td>{showDate(x.due)}</td><td className="num">{money(x.balance)}</td><td><span className={`agepill ${tones[BUCKETS.indexOf(x.bucket)]}`}>{x.bucket}</span></td></tr>)}</tbody></table></div>}</Card>
      <Card title={`Supplier bills${bk ? ', ' + bk : ''}`}>{list(bil).length === 0 ? <div className="muted">Nothing here.</div> : <div className="tw"><table><thead><tr><th>Bill</th><th>Supplier</th><th>Due</th><th className="num">Balance</th><th>Age</th></tr></thead><tbody>{list(bil).map((x) => <tr key={x.id}><td>{x.no}</td><td><PartyName kind="supplier" name={x.supplier} /></td><td>{showDate(x.due)}</td><td className="num">{money(x.balance)}</td><td><span className={`agepill ${tones[BUCKETS.indexOf(x.bucket)]}`}>{x.bucket}</span></td></tr>)}</tbody></table></div>}</Card>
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
      <div className="tiles">
        <Tile kind="pos" label="Total assets counted" value={money(assets)} />
        <Tile kind="neg" label="Total liabilities counted" value={money(liabilities)} />
        <Tile kind={assets - liabilities < 0 ? 'neg' : 'pos'} label="Net position" value={money(round2(assets - liabilities))} subClass={assets - liabilities < 0 ? 'bad' : ''} sub={assets - liabilities < 0 ? 'Liabilities are higher than assets' : 'Assets cover the liabilities'} />
      </div>
      <div className="cols2">
        <Card title="What we have" right={money(assets)}>
          <Stack parts={[{ l: 'Cash in hand', v: p.cash, tone: 'cash' }, { l: 'Bank', v: p.bank, tone: 'bank' }, { l: 'Receivables', v: p.receivable, tone: 'amber' }]} />
          <KV rows={[['Cash in hand', money(p.cash)], ['Bank', money(p.bank)], ['Receivables (' + p.recCount + ' invoices)', money(p.receivable)]]} />
        </Card>
        <Card title="What we owe" right={money(liabilities)}>
          <Stack parts={[{ l: 'Payables', v: p.payable, tone: 'warn' }, { l: 'Loan installments', v: p.inst, tone: 'dark' }, { l: 'Lump sum', v: p.lump, tone: 'bad' }]} />
          <KV rows={[['Payables (' + p.payCount + ' bills)', money(p.payable)], ['Loans, installments remaining', money(p.inst)], ['Loans, lump sum outstanding', money(p.lump)], ['  lump sum plus any contingent draw', money(p.lumpPlusContingent)]]} />
        </Card>
      </div>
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