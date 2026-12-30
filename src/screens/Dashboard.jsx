import { actions } from '../lib/data'
import { useState } from 'react'
import { monthSales, termsGap, discountsTracker, loanSummary } from '../lib/calc'
import { balance, totalMoney, owedSummary, attentionItems, custodyAge, dayTill, salesOn, invoicesView, ACCT_NAME } from '../lib/calc'
import { todayStr, addDays, diffDays, money, showDate, shortDate, monthStart, round2 } from '../lib/dates'
import { CloseReminder, UnclosedNotice } from './DayClose'
import { Tile, Card, Money, Field, useResult } from '../components'
import { PartyName } from '../party'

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
  return { t, till, ms: monthSales(s), terms: termsGap(s), disc: discountsTracker(s), owed, today, month, days, series, bank: balance(s, 'bank'), a: owner('ownerA'), b: owner('ownerB'), total: totalMoney(s), attention: attentionItems(s) }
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
  const row = (x, who, ref, kind) => (
    <div key={x.id} className="list-row">
      <span><PartyName kind={kind} name={who} /><br /><span className="muted small">{ref} {x.no}, {x.daysOver} days overdue</span></span>
      <b className="bad num">{money(x.balance)}</b>
    </div>
  )
  return (
    <div className="cols2">
      <Card title="Customers to chase">
        {owed.overdueInv.length ? owed.overdueInv.map((x) => row(x, x.customer, 'Invoice', 'customer')) : <div className="muted">No overdue customer invoices.</div>}
      </Card>
      <Card title="Suppliers to pay">
        {owed.overdueBills.length ? owed.overdueBills.map((x) => row(x, x.supplier, 'Bill', 'supplier')) : <div className="muted">No overdue supplier bills.</div>}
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

const GO_LABEL = { custody: 'Deposit cash', dayclose: 'Close days', bank: 'Match lines', sales: 'See sales', purchases: 'See bills' }

/** The one number that matters, and where it sits: a single bar split into till, Yusuf, Hunaid and bank. */
function MoneyHero({ D, go }) {
  const parts = [
    { key: 'till', label: 'Shop till', amt: D.till.closing, color: 'var(--cash)', note: `Opened at ${money(D.till.opening)}` },
    { key: 'ya', label: 'Yusuf carrying', amt: D.a.bal, color: '#c77d0a', note: D.a.bal > 0.005 ? (D.a.days >= 1 ? `${D.a.days} day${D.a.days > 1 ? 's' : ''}, not banked` : 'Taken today') : 'Nothing carried', late: D.a.days >= 1 && D.a.bal > 0.005 },
    { key: 'hb', label: 'Hunaid carrying', amt: D.b.bal, color: '#8a5bb8', note: D.b.bal > 0.005 ? (D.b.days >= 1 ? `${D.b.days} day${D.b.days > 1 ? 's' : ''}, not banked` : 'Taken today') : 'Nothing carried', late: D.b.days >= 1 && D.b.bal > 0.005 },
    { key: 'bank', label: 'Bank', amt: D.bank, color: 'var(--bank)', note: 'From recorded entries' },
  ]
  const sum = parts.reduce((a, x) => a + Math.max(x.amt, 0), 0) || 1
  return (
    <section className="dash-hero card">
      <div className="dash-total">
        <span className="lab">All the money</span>
        <b className="num">AED {money(D.total)}</b>
        <span className="muted small">Till + both owners + bank. Always equal to the four boxes below.</span>
      </div>
      <div className="dash-bar" role="img" aria-label="Share of the money held in each place">
        {parts.map((x) => x.amt > 0.005 && <span key={x.key} style={{ width: `${(Math.max(x.amt, 0) / sum) * 100}%`, background: x.color }} title={`${x.label}: ${money(x.amt)}`} />)}
      </div>
      <div className="dash-parts">
        {parts.map((x) => (
          <button key={x.key} type="button" className={`dash-part ${x.late ? 'late' : ''}`} onClick={() => go(x.key === 'bank' ? 'bank' : x.key === 'till' ? 'dayclose' : 'custody')}>
            <span className="dot" style={{ background: x.color }} />
            <span className="nm">{x.label}</span>
            <b className="num">{money(x.amt)}</b>
            <span className="nt">{x.note}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** What has happened today, and whether the day is closed. */
function TodayPanel({ s, D, go }) {
  const on = s.movements.filter((m) => m.date === D.t)
  const sum = (fn) => round2(on.filter(fn).reduce((a, m) => a + m.amount, 0))
  const collected = sum((m) => m.from === 'customer' && /^Payment from/.test(m.note || ''))
  const paidOut = sum((m) => m.to === 'supplier' || m.to === 'expense')
  const closed = s.closedDays[D.t]
  return (
    <section className="dash-today card">
      <div className="row between"><h2>Today</h2>{closed ? <span className="pill ok">Closed</span> : <span className="pill warn">Open</span>}</div>
      <div className="dash-kv">
        <div><span>Sales</span><b className="num">{money(D.today.total)}</b><em>{D.today.rows.length} invoice{D.today.rows.length === 1 ? '' : 's'}, credit {money(D.today.credit)}</em></div>
        <div><span>Collected from customers</span><b className="num">{money(collected)}</b></div>
        <div><span>Paid out (suppliers, expenses)</span><b className="num">{money(paidOut)}</b></div>
        <div className="hl"><span>Till should hold</span><b className="num">{money(D.till.closing)}</b></div>
      </div>
      {!closed && <button className="btn primary" onClick={() => go('dayclose')}>Count the till and close the day</button>}
    </section>
  )
}

/** Everything that needs a person, worst first, each with the button that fixes it. */
function AttentionCards({ items, go }) {
  if (!items.length) return <div className="callout good"><span><b>All clear.</b> Every day is closed, no cash is sitting with an owner, and every bank line is matched.</span></div>
  const rank = { bad: 0, warn: 1, info: 2 }
  const sorted = [...items].sort((a, b) => (rank[a.level] ?? 3) - (rank[b.level] ?? 3))
  return (
    <div className="dash-att">
      {sorted.map((it, i) => (
        <div key={i} className={`att ${it.level}`}>
          <span className="tx">{it.text}</span>
          {it.go && <button type="button" className="btn sm" onClick={() => go(it.go)}>{GO_LABEL[it.go] || 'Open'}</button>}
        </div>
      ))}
    </div>
  )
}

/** Money to come in and go out, with the overdue part in red. */
function Outlook({ owed, go }) {
  const net7 = round2(owed.in7 - owed.out7)
  return (
    <section className="card dash-out">
      <h2>Money coming and going</h2>
      <div className="dash-pair">
        <button type="button" className="side in" onClick={() => go('customers')}>
          <span className="lab">Customers owe us</span>
          <b className="num">{money(owed.receivable)}</b>
          <span className={owed.recOverdue ? 'bad' : 'muted'}>{owed.recOverdue ? `${money(owed.recOverdue)} overdue` : 'None overdue'}</span>
        </button>
        <button type="button" className="side out" onClick={() => go('purchases')}>
          <span className="lab">We owe suppliers</span>
          <b className="num">{money(owed.payable)}</b>
          <span className={owed.payOverdue ? 'bad' : 'muted'}>{owed.payOverdue ? `${money(owed.payOverdue)} overdue` : 'None overdue'}</span>
        </button>
      </div>
      <div className="dash-next">
        <div><span>Next 7 days</span><b className={`num ${net7 < 0 ? 'bad' : ''}`}>{net7 > 0 ? '+' : ''}{money(net7)}</b><em>in {money(owed.in7)}, out {money(owed.out7)}</em></div>
        <div><span>Next 30 days</span><b className={`num ${owed.gap30 < 0 ? 'bad' : ''}`}>{owed.gap30 > 0 ? '+' : ''}{money(owed.gap30)}</b><em>in {money(owed.in30)}, out {money(owed.out30)}</em></div>
      </div>
    </section>
  )
}

/** Total money over 14 days as a line with the real figures on it. */
function Trend({ D, month }) {
  // Start the line on the first day that actually held money, so the days before the system was in use do not look like growth.
  const first = Math.max(D.series.findIndex((n) => n > 0.005), 0)
  const v = D.series.slice(first)
  const days = D.days.slice(first)
  if (v.length < 2) return <section className="card dash-trend"><h2>Total money, last 14 days</h2><div className="muted">The line appears after the second day of entries.</div><div className="dash-month"><span>Sales this month</span><b className="num">{money(D.ms.total)}</b><em>cash and card {money(D.ms.cash)}, credit {money(D.ms.credit)}</em></div></section>
  const max = Math.max(...v), min = Math.min(...v), span = max - min || 1
  const W = 560, H = 120, pad = 8
  const x = (i) => pad + (i / (v.length - 1)) * (W - pad * 2)
  const y = (n) => pad + (1 - (n - min) / span) * (H - pad * 2)
  const pts = v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`)
  const change = round2(v[v.length - 1] - v[0])
  return (
    <section className="card dash-trend">
      <div className="row between"><h2>Total money, last 14 days</h2><span className={`pill ${change >= 0 ? 'ok' : 'bad'}`}>{change >= 0 ? '+' : ''}{money(change)} since {shortDate(days[0])}</span></div>
      <figure style={{ margin: 0 }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Total money moved from ${money(v[0])} to ${money(v[v.length - 1])} since ${shortDate(days[0])}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          <polygon points={`${x(0)},${H} ${pts.join(' ')} ${x(v.length - 1)},${H}`} fill="var(--cash)" opacity="0.10" />
          <polyline points={pts.join(' ')} fill="none" stroke="var(--cash)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(v.length - 1)} cy={y(v[v.length - 1])} r="5" fill="var(--cash)" />
        </svg>
        <div className="row between small muted"><span>{shortDate(days[0])}: {money(v[0])}</span><span>Today: <b style={{ color: 'var(--ink)' }}>{money(v[v.length - 1])}</b></span></div>
      </figure>
      <div className="dash-month"><span>Sales this month</span><b className="num">{money(D.ms.total)}</b><em>cash and card {money(D.ms.cash)}, credit {money(D.ms.credit)}</em></div>
    </section>
  )
}

export default function Dashboard({ s, go }) {
  const D = useDashData(s)
  const { owed } = D
  const overdueRows = [...owed.overdueInv.map((x) => ({ ...x, who: x.customer, ref: 'Invoice' })), ...owed.overdueBills.map((x) => ({ ...x, who: x.supplier, ref: 'Bill', pay: true }))]
  return (
    <>
      <div className="topbar">
        <div>
          <h1>Today, {showDate(D.t)}</h1>
          <div className="muted">Every figure is calculated from entries. Nothing is typed twice.</div>
        </div>
        <div className="row">
          <button className="btn" onClick={() => go('sales')}>Record a sale</button>
          <button className="btn dark" onClick={() => go('custody')}>Move cash</button>
        </div>
      </div>

      <div className="dash-top">
        <MoneyHero D={D} go={go} />
        <TodayPanel s={s} D={D} go={go} />
      </div>

      <section className="stack" style={{ gap: 10 }}>
        <h2>Needs attention{D.attention.length ? <span className="pill bad" style={{ marginLeft: 8 }}>{D.attention.length}</span> : null}</h2>
        <AttentionCards items={D.attention} go={go} />
      </section>

      <div className="dash-mid">
        <Outlook owed={owed} go={go} />
        <Trend D={D} />
      </div>

      {overdueRows.length > 0 && (
        <Card title="Overdue, most urgent first" right="Customers to chase and suppliers to pay">
          {overdueRows.sort((a, b) => b.daysOver - a.daysOver).slice(0, 6).map((x) => (
            <div key={x.ref + x.id} className="list-row">
              <span><PartyName kind={x.pay ? 'supplier' : 'customer'} name={x.who} /><br /><span className="muted small">{x.ref} {x.no}, {x.daysOver} days overdue</span></span>
              <span className="row" style={{ gap: 12 }}><span className={`pill ${x.pay ? 'warn' : 'bad'}`}>{x.pay ? 'We pay' : 'They pay'}</span><b className="bad num">{money(x.balance)}</b></span>
            </div>
          ))}
        </Card>
      )}

      <h2 style={{ marginTop: 6 }} className="muted">Other figures</h2>
      <div className="dash-other">
        <Card title="Payment terms gap" right="Weighted by amount">
          <div className="dash-kv small4">
            <div><span>Days we wait for customers</span><b className="num">{D.terms.dso}</b></div>
            <div><span>Days we take to pay suppliers</span><b className="num">{D.terms.dpo}</b></div>
            <div><span>Gap</span><b className={`num ${D.terms.gap > 0 ? 'warnc' : 'ok'}`}>{D.terms.gap}</b><em>{D.terms.gap > 0 ? 'We pay before we are paid' : 'Suppliers fund us'}</em></div>
            <div><span>Cash buffer needed</span><b className="num">{money(D.terms.buffer)}</b></div>
          </div>
        </Card>
        <Card title="Discounts this month"><div className="kv" style={{ borderTop: 0, paddingTop: 0 }}><span>Given to customers</span><b className="num">{money(D.disc.givenMonth)}</b><span>Received from suppliers</span><b className="num">{money(D.disc.receivedMonth)}</b><span className="muted">All time, given</span><b className="num">{money(D.disc.givenAll)}</b><span className="muted">All time, received</span><b className="num">{money(D.disc.receivedAll)}</b></div></Card>
      </div>
      <Liabilities s={s} owner />
    </>
  )
}