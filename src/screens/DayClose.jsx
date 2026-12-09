import { useState } from 'react'
import { actions } from '../lib/data'
import { dayTill, nameOf } from '../lib/calc'
import { todayStr, addDays, money, showDate, shortDate, round2 } from '../lib/dates'
import { Card, Field, Tile, useResult, Pill } from '../components'

export function CountForm({ s, date, onDone }) {
  const res = useResult()
  const d = dayTill(s, date)
  const [c, setC] = useState('')
  const [reason, setReason] = useState('')
  const counted = c === '' ? null : parseFloat(c)
  const diff = counted === null || Number.isNaN(counted) ? null : round2(counted - d.closing)
  const closed = s.closedDays[date]
  if (closed) return <div className="callout good">Closed by {closed.by}. Counted {money(closed.counted)}, expected {money(closed.expected)}.{closed.diff ? ` Difference ${money(closed.diff)}: ${closed.reason}` : ''}</div>
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (res(await actions.closeDay({ date, counted: counted ?? NaN, reason }), 'Day closed. Till entries for this day are now locked.')) onDone?.() }}>
      <div className="fgrid">
        <Field label="Cash counted in the till (AED)" id={`cc-${date}`}><input id={`cc-${date}`} inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} placeholder="0.00" /></Field>
        {diff !== null && diff !== 0 && <Field label="Why is it different? (required)" id={`cr-${date}`}><input id={`cr-${date}`} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
      </div>
      {diff !== null && <div className={`callout ${diff === 0 ? 'good' : 'bad'}`}>{diff === 0 ? 'Counted cash matches the system exactly.' : `${diff < 0 ? 'Short' : 'Over'} by ${money(Math.abs(diff))}. An adjustment entry will be booked with your reason.`}</div>}
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Close the day</button></div>
    </form>
  )
}

export default function DayClose({ s }) {
  const res = useResult()
  const t = todayStr()
  const [date, setDate] = useState(s.closedDays[addDays(t, -1)] ? t : addDays(t, -1))
  const d = dayTill(s, date)
  const moves = s.movements.filter((m) => m.date === date && (m.from === 'till' || m.to === 'till'))
  const history = Object.entries(s.closedDays).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 12)
  return (
    <>
      <div className="topbar"><div><h1>Close the day</h1><div className="muted">Count the till, compare with the system, and lock the day</div></div>
        <div className="seg"><button className={date === addDays(t, -1) ? 'on' : ''} onClick={() => setDate(addDays(t, -1))}>Yesterday</button><button className={date === t ? 'on' : ''} onClick={() => setDate(t)}>Today</button></div></div>
      <div className="tiles">
        <Tile kind="cash" label="Opening" value={money(d.opening)} sub={showDate(date)} />
        <Tile label="Cash in" value={money(d.inn)} />
        <Tile label="Cash out" value={money(d.out)} />
        <Tile kind="cash" label="Expected in till" value={money(d.closing)} sub="Opening + in - out" />
      </div>
      <Card title="Count and close"><CountForm s={s} date={date} />
        {s.closedDays[date] && s.user?.role === 'owner' && <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={async () => res(await actions.reopenDay(date), 'Day reopened.')}>Reopen this day</button></div>}
      </Card>
      <Card title={`Till movements on ${shortDate(date)}`}>
        {moves.length ? <div className="tw"><table><thead><tr><th>What</th><th>From</th><th>To</th><th className="num">Amount</th></tr></thead>
          <tbody>{moves.map((m) => <tr key={m.id}><td>{m.note}</td><td>{nameOf(m.from)}</td><td>{nameOf(m.to)}</td><td className="num">{money(m.amount)}</td></tr>)}</tbody></table></div> : <div className="muted">No till movements.</div>}
      </Card>
      <Card title="Recent closes">
        <div className="tw"><table><thead><tr><th>Date</th><th className="num">Expected</th><th className="num">Counted</th><th className="num">Difference</th><th>Reason</th></tr></thead>
          <tbody>{history.map(([k, v]) => <tr key={k}><td>{shortDate(k)}</td><td className="num">{money(v.expected)}</td><td className="num">{money(v.counted)}</td><td className="num">{v.diff ? <Pill kind="bad">{money(v.diff)}</Pill> : <Pill kind="ok">Balanced</Pill>}</td><td>{v.reason}</td></tr>)}</tbody></table></div>
      </Card>
    </>
  )
}
