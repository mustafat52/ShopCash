import { actions } from '../lib/data'
import { useState } from 'react'
import { monthSales, termsGap, discountsTracker, partnerBalances, loanSummary } from '../lib/calc'
import { balance, totalMoney, owedSummary, attentionItems, custodyAge, dayTill, salesOn, invoicesView, ACCT_NAME } from '../lib/calc'
import { todayStr, addDays, diffDays, money, showDate, shortDate, monthStart, round2 } from '../lib/dates'
import { CloseReminder, UnclosedNotice } from './DayClose'
import { Tile, Card, Money, Field, useResult } from '../components'

export function useDashData(s) {
  const t = todayStr()
  const till = dayTill(s, t)
  const owed = owedSummary(s)
  const today = salesOn(s, t)
  const month = monthSales(s).total
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13))
  const series = days.map((d) => totalMoney(s, d))
  const owner = (o) => {
    const since = custodyAge(s, o)
    return { bal: balance(s, o), since, days: since ? diffDays(t, since) : 0 }
  }
  return { t, till, ms: monthSales(s), terms: termsGap(s), disc: discountsTracker(s), partners: partnerBalances(s), owed, today, month, days, series, bank: balance(s, 'bank'), a: owner('ownerA'), b: owner('ownerB'), total: totalMoney(s), attention: attentionItems(s) }
}

export function Balances({ D }) {
  const carry = (o) => (o.bal > 0.005 ? (o.days >= 1 ? `Since ${shortDate(o.since)}, not yet banked` : 'Taken today') : 'Nothing carried')
  return (
    <div className="tiles">
      <Tile kind="cash" label="Shop till" value={money(D.till.closing)} sub={`Opened at ${money(D.till.opening)}`} />
      <Tile kind="cash" label="Yusuf is carrying" value={money(D.a.bal)} sub={carry(D.a)} subClass={D.a.days >= 1 && D.a.bal > 0 ? 'warnc' : ''} />
      <Tile kind="cash" label="Hunaid is carrying" value={money(D.b.bal)} sub={carry(D.b)} subClass={D.b.days >= 1 && D.b.bal > 0 ? 'warnc' : ''} />
      <Tile kind="bank" label="Bank" value={money(D.bank)} sub="From recorded entries" />
    </div>
  )
}

export function Attention({ items, go }) {
  if (!items.length) return <div className="callout good">Nothing needs attention. Every day is closed and every bank line is matched.</div>
  return (
    <div className="stack" style={{ gap: 10 }}>
      {items.map((it, i) => (
        <div key={i} className={`callout ${it.level === 'bad' ? 'bad' : it.level === 'warn' ? 'warn' : ''}`}>
          <span>{it.text}</span>
          {go && <button className="linkbtn" onClick={() => go(it.go)}>Open</button>}
        </div>
      ))}
    </div>
  )
}

export function Chart({ D }) {
  const max = Math.max(...D.series)
  const min = Math.min(...D.series)
  const span = max - min || 1
  return (
    <>
      <div className="bars" role="img" aria-label="Total money over the last 14 days">
        {D.series.map((v, i) => <div key={i} style={{ height: `${25 + ((v - min) / span) * 75}%` }} title={`${shortDate(D.days[i])}: ${money(v)}`} />)}
      </div>
      <div className="row between small muted" style={{ marginTop: 6 }}><span>{shortDate(D.days[0])}</span><span>Today</span></div>
    </>
  )
}

export function OverdueLists({ owed }) {
  const row = (x, who, ref) => (
    <div key={x.id} className="list-row">
      <span>{who}<br /><span className="muted small">{ref} {x.no}, {x.daysOver} days overdue</span></span>
      <b className="bad num">{money(x.balance)}</b>
    </div>
  )
  return (
    <div className="cols2">
      <Card title="Customers to chase">
        {owed.overdueInv.length ? owed.overdueInv.map((x) => row(x, x.customer, 'Invoice')) : <div className="muted">No overdue customer invoices.</div>}
      </Card>
      <Card title="Suppliers to pay">
        {owed.overdueBills.length ? owed.overdueBills.map((x) => row(x, x.supplier, 'Bill')) : <div className="muted">No overdue supplier bills.</div>}
      </Card>
    </div>
  )
}

function Liabilities({ s, owner }) {
  const res = useResult()
  const st = s.settings || {}
  const [f, setF] = useState({ liab_short: st.liab_short ?? '', liab_long: st.liab_long ?? '' })
  const short = Number(f.liab_short) || 0, long = Number(f.liab_long) || 0
  return (
    <Card title="Partner liabilities" right="Amounts the business owes the partners themselves. Entered by hand, they are not part of the cash figures.">
      <div className="fgrid">
        <Field label="Short-term (AED)" id="ll-s"><input id="ll-s" inputMode="decimal" readOnly={!owner} value={f.liab_short} onChange={(e) => setF({ ...f, liab_short: e.target.value })} /></Field>
        <Field label="Long-term (AED)" id="ll-l"><input id="ll-l" inputMode="decimal" readOnly={!owner} value={f.liab_long} onChange={(e) => setF({ ...f, liab_long: e.target.value })} /></Field>
        <div className="field"><label>Total</label><b className="num" style={{ padding: '9px 0' }}>{money(short + long)}</b></div>
        {owner && <div className="field"><label>&nbsp;</label><button className="btn" onClick={async () => res(await actions.saveSettings(f), 'Saved.')}>Save</button></div>}
      </div>
    </Card>
  )
}

export default function Dashboard({ s, go }) {
  const D = useDashData(s)
  const { owed } = D
  return (
    <>
      <div className="topbar">
        <div>
          <h1>Today, {showDate(D.t)}</h1>
          <div className="muted">Every figure is calculated from entries. Nothing is typed twice.</div>
        </div>
        <div className="row">
          {s.closedDays[D.t] ? <span className="pill ok">Today is closed</span> : <span className="pill warn">Day open</span>}
          <button className="btn dark" onClick={() => go('custody')}>Move cash</button>
        </div>
      </div>

      <section className="stack" style={{ gap: 10 }}>
        <div className="row between">
          <h2>Where the money is</h2>
          <div className="muted">Total <b style={{ color: 'var(--ink)', fontSize: 18 }}>AED {money(D.total)}</b>, always equal to the four boxes</div>
        </div>
        <Balances D={D} />
      </section>

      <UnclosedNotice s={s} />
      <CloseReminder s={s} />
      <Card title="Needs attention"><Attention items={D.attention} go={go} /></Card>

      <div className="tiles">
        <Tile small label="Customers owe us" value={money(owed.receivable)} sub={`${money(owed.recOverdue)} overdue`} subClass={owed.recOverdue ? 'bad' : ''} />
        <Tile small label="We owe suppliers" value={money(owed.payable)} sub={`${money(owed.payOverdue)} overdue`} subClass={owed.payOverdue ? 'bad' : ''} />
        <Tile small label="Next 7 days" value={money(round2(owed.in7 - owed.out7))} sub={`In ${money(owed.in7)}, out ${money(owed.out7)}`} />
        <Tile small label="Next 30 days" value={money(owed.gap30)} sub={`In ${money(owed.in30)}, out ${money(owed.out30)}`} />
        <Tile small label="Sales today" value={money(D.today.total)} sub={`Cash and card ${money(D.today.cash)}, credit ${money(D.today.credit)}`} />
        <Tile small label="Sales this month" value={money(D.ms.total)} sub={`Cash and card ${money(D.ms.cash)}, credit ${money(D.ms.credit)}`} />
      </div>

      <Card title="Payment terms gap" right="Customer terms against supplier terms, weighted by amount">
        <div className="tiles">
          <Tile small label="Days we wait for customers (DSO)" value={D.terms.dso} />
          <Tile small label="Days we take to pay suppliers (DPO)" value={D.terms.dpo} />
          <Tile small label="Gap in days" value={D.terms.gap} subClass={D.terms.gap > 0 ? 'warnc' : 'ok'} sub={D.terms.gap > 0 ? 'We pay before we are paid' : 'Suppliers fund us'} />
          <Tile small label="Cash buffer needed" value={money(D.terms.buffer)} sub={`Average purchases ${money(D.terms.daily)} a day`} />
        </div>
      </Card>
      <div className="cols2">
        <Card title="Discounts this month"><div className="kv" style={{ borderTop: 0, paddingTop: 0 }}><span>Given to customers</span><b className="num">{money(D.disc.givenMonth)}</b><span>Received from suppliers</span><b className="num">{money(D.disc.receivedMonth)}</b><span className="muted">All time, given</span><b className="num">{money(D.disc.givenAll)}</b><span className="muted">All time, received</span><b className="num">{money(D.disc.receivedAll)}</b></div></Card>
        <Card title="Partners owe the business"><div className="kv" style={{ borderTop: 0, paddingTop: 0 }}>{D.partners.map((p) => [<span key={p.acct + 'n'}>{p.name}</span>, <b key={p.acct + 'v'} className="num">{money(p.due)}</b>])}</div></Card>
      </div>
      <Liabilities s={s} owner />

      <Card title="Total money, last 14 days" right="Till + owners + bank"><Chart D={D} /></Card>
      <OverdueLists owed={owed} />
    </>
  )
}