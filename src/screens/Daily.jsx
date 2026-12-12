import { Fragment, useState } from 'react'
import { cashFlow, dayDetail, dayTracker } from '../lib/calc'
import { todayStr, addDays, money, showDate, shortDate } from '../lib/dates'
import { Card, Tabs, Pill, Tile, Empty } from '../components'

function Group({ title, groups, total }) {
  return (
    <Card title={title} right={money(total)}>
      {groups.length ? (
        <div className="tw"><table><tbody>
          {groups.map((g) => (
            <Fragment key={g.label}>
              <tr className="total"><td>{g.label}</td><td className="num">{money(g.total)}</td></tr>
              {g.items.map((m) => <tr key={m.id}><td className="muted">&nbsp;&nbsp;{m.note || '-'}</td><td className="num">{money(m.amount)}</td></tr>)}
            </Fragment>
          ))}
        </tbody></table></div>
      ) : <Empty>Nothing.</Empty>}
    </Card>
  )
}

function DayByDay({ s }) {
  const t = todayStr()
  const [from, setFrom] = useState(addDays(t, -29))
  const [to, setTo] = useState(t)
  const rows = from <= to && to >= from ? cashFlow(s, from, to) : []
  const shown = rows.slice(-120)
  return (
    <Card title="Day by day cash and bank" right={<span className="row" style={{ gap: 8 }}><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} /><input type="date" aria-label="To" value={to} max={t} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} /></span>}>
      <div className="tw"><table>
        <thead><tr><th>Date</th><th className="num">Cash opening</th><th className="num">Cash in</th><th className="num">Cash out</th><th className="num">Cash closing</th><th className="num">Bank opening</th><th className="num">Bank in</th><th className="num">Bank out</th><th className="num">Bank closing</th><th className="num">Total</th><th>Check</th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.date}><td>{shortDate(r.date)}</td><td className="num">{money(r.openCash)}</td><td className="num">{money(r.cashIn)}</td><td className="num">{money(r.cashOut)}</td><td className="num">{money(r.closeCash)}</td><td className="num">{money(r.openBank)}</td><td className="num">{money(r.bankIn)}</td><td className="num">{money(r.bankOut)}</td><td className="num">{money(r.closeBank)}</td><td className="num"><b>{money(r.total)}</b></td><td>{r.alert === 'OK' ? <Pill kind="ok">OK</Pill> : <Pill kind="bad">Negative</Pill>}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="muted small" style={{ marginTop: 8 }}>Cash means the shop till plus cash held by both owners. Moving cash between them, or from cash to bank, is not counted as money in or out of the business.</div>
    </Card>
  )
}

function PickDate({ s }) {
  const t = todayStr()
  const [d, setD] = useState(t)
  const x = dayDetail(s, d)
  return (
    <>
      <Card title="Pick a date" right={<input type="date" aria-label="Date" value={d} max={t} onChange={(e) => setD(e.target.value || t)} style={{ width: 160 }} />}>
        <div className="tiles">
          <Tile label="Cash opening" value={money(x.openCash)} />
          <Tile label="Cash closing" value={money(x.closeCash)} sub={`${money(x.totals.cashIn)} in, ${money(x.totals.cashOut)} out`} />
          <Tile kind="bank" label="Bank opening" value={money(x.openBank)} />
          <Tile kind="bank" label="Bank closing" value={money(x.closeBank)} sub={`${money(x.totals.bankIn)} in, ${money(x.totals.bankOut)} out`} />
        </div>
      </Card>
      <div className="cols2">
        <Group title="Cash in" groups={x.cashIn} total={x.totals.cashIn} />
        <Group title="Cash out" groups={x.cashOut} total={x.totals.cashOut} />
        <Group title="Bank in" groups={x.bankIn} total={x.totals.bankIn} />
        <Group title="Bank out" groups={x.bankOut} total={x.totals.bankOut} />
      </div>
      {x.internal.length > 0 && <Card title="Moves between till and owners" right="Not counted as in or out"><div className="tw"><table><tbody>{x.internal.map((m) => <tr key={m.id}><td>{m.note}</td><td className="num">{money(m.amount)}</td></tr>)}</tbody></table></div></Card>}
    </>
  )
}

function Tracker({ s }) {
  const rows = dayTracker(s, 14)
  return (
    <Card title="Daily cash tracker" right="Last 14 days: what each owner holds, the till, and the count">
      <div className="tw"><table>
        <thead><tr><th>Date</th><th className="num">With Yusuf</th><th className="num">With Hunaid</th><th className="num">Shop till</th><th className="num">Counted</th><th className="num">Difference</th><th>Status</th><th>Reason</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.date}><td>{showDate(r.date)}</td><td className="num">{money(r.withA)}</td><td className="num">{money(r.withB)}</td><td className="num">{money(r.till)}</td><td className="num">{r.counted == null ? '' : money(r.counted)}</td><td className="num">{r.diff == null ? '' : money(r.diff)}</td>
            <td>{r.status === 'OK' ? <Pill kind="ok">OK</Pill> : r.status === 'Uncounted' ? <Pill kind="warn">Not counted</Pill> : r.status === 'Not closed' ? <Pill kind="warn">Not closed</Pill> : <Pill kind="bad">{r.status === 'SHORT' ? 'Short' : 'Excess'}</Pill>}</td><td>{r.reason}</td></tr>
        ))}</tbody>
      </table></div>
    </Card>
  )
}

export default function Daily({ s }) {
  const [tab, setTab] = useState('days')
  return (
    <>
      <div className="topbar"><div><h1>Daily cash flow</h1><div className="muted">Every day's opening, money in, money out and closing for cash and bank</div></div></div>
      <Tabs value={tab} onChange={setTab} options={[['days', 'Day by day'], ['date', 'Pick a date'], ['tracker', 'Cash tracker']]} />
      <div style={{ height: 12 }} />
      {tab === 'days' ? <DayByDay s={s} /> : tab === 'date' ? <PickDate s={s} /> : <Tracker s={s} />}
    </>
  )
}