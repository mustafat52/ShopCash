import { useState } from 'react'
import { actions } from '../lib/data'
import { dayTill, nameOf, unclosedDays, salesOn, balance } from '../lib/calc'
import { todayStr, addDays, money, showDate, shortDate, round2 } from '../lib/dates'
import { Card, Field, Tile, useResult, Pill } from '../components'

const copyDay = async (text) => { try { await navigator.clipboard.writeText(text); return true } catch { try { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok } catch { return false } } }

/** A short end-of-day message for the owners' WhatsApp group. Built only from what the system holds for that date. */
export function daySummaryText(s, date) {
  const shop = s.settings?.shop_name || 'Shop'
  const d = dayTill(s, date)
  const sales = salesOn(s, date)
  const on = s.movements.filter((m) => m.date === date)
  const sum = (fn) => round2(on.filter(fn).reduce((a, m) => a + m.amount, 0))
  const collected = sum((m) => m.from === 'customer')
  const expenses = sum((m) => m.to === 'expense')
  const suppliers = sum((m) => m.to === 'supplier')
  const c = s.closedDays[date]
  const till = c ? (c.uncounted ? `Closed without a count at ${money(c.counted)}` : `Counted ${money(c.counted)}, ${c.diff === 0 ? 'no difference' : `${c.diff < 0 ? 'short' : 'over'} by ${money(Math.abs(c.diff))}${c.reason ? ` (${c.reason})` : ''}`}`) : 'Not counted yet'
  const A = balance(s, 'ownerA', date), B = balance(s, 'ownerB', date), bank = balance(s, 'bank', date)
  return [
    `${shop}, day summary, ${showDate(date)}`,
    '',
    `Sales: AED ${money(sales.total)} in ${sales.rows.length} invoice${sales.rows.length === 1 ? '' : 's'} (cash and card ${money(sales.cash)}, credit ${money(sales.credit)})`,
    `Collected from customers: AED ${money(collected)}`,
    `Paid to suppliers: AED ${money(suppliers)}`,
    `Expenses: AED ${money(expenses)}`,
    '',
    `Shop till: opening ${money(d.opening)}, in ${money(d.inn)}, out ${money(d.out)}, expected ${money(d.closing)}`,
    `Till count: ${till}`,
    `Carried by Yusuf: ${money(A)}`,
    `Carried by Hunaid: ${money(B)}`,
    `Bank: ${money(bank)}`,
    `Total money: AED ${money(round2(d.closing + A + B + bank))}`,
  ].join('\n')
}

/** Reminder for today: what the till should hold, and to count it before leaving. */
export function CloseReminder({ s, count }) {
  const t = todayStr()
  if (s.closedDays[t]) return null
  const d = dayTill(s, t)
  return (
    <div className="callout notice" role="status">
      <span>The system expects <b>{money(d.closing)}</b> in the till today. Count the cash and close the day before you leave.</span>
      {count}
    </div>
  )
}

/** Red warning for every earlier day that was not closed. Stays until each one is counted and closed. */
export function UnclosedNotice({ s }) {
  const days = unclosedDays(s)
  if (!days.length) return null
  const owner = s.user?.role === 'owner'
  const list = days.length > 4 ? `${days.slice(0, 4).map((d) => showDate(d)).join(', ')} and ${days.length - 4} more` : days.map((d) => showDate(d)).join(', ')
  return (
    <div className="callout bad" role="alert">
      <span><b>{days.length === 1 ? '1 earlier day has' : `${days.length} earlier days have`} not been closed:</b> {list}. {owner ? 'Count the till and close ' + (days.length === 1 ? 'it' : 'them') + '.' : 'Only an owner can close an earlier day. Please tell an owner.'}</span>
      {owner && <a className="btn sm" href="#/dayclose">Close them</a>}
    </div>
  )
}

/** Owners only: close a day at the system's figure without a count, with a reason. Marked "not counted" everywhere. */
function CloseUncounted({ date, onDone }) {
  const res = useResult()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  if (!open) return <div style={{ marginTop: 12 }}><button type="button" className="linkbtn" onClick={() => setOpen(true)}>Nothing to count, or the shop was shut? Close this day without a count</button></div>
  return (
    <form className="stack" style={{ marginTop: 12 }} onSubmit={async (e) => { e.preventDefault(); if (res(await actions.closeUncounted({ date, reason }), 'Day closed without a count. It is marked "not counted".')) onDone?.() }}>
      <div className="callout warn"><span>This closes {showDate(date)} at the system's figure. <b>Nobody counts the till</b>, so a shortage on this day would not be caught. The day will show as "not counted".</span></div>
      <div className="fgrid"><Field label="Reason (required)" id="cu-r"><input id="cu-r" autoFocus placeholder="For example: shop closed, public holiday" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" type="submit" disabled={!reason.trim()}>Close without a count</button></div>
    </form>
  )
}

export function CountForm({ s, date, onDone }) {
  const res = useResult()
  const d = dayTill(s, date)
  const [c, setC] = useState('')
  const [reason, setReason] = useState('')
  const counted = c === '' ? null : parseFloat(c)
  const diff = counted === null || Number.isNaN(counted) ? null : round2(counted - d.closing)
  const closed = s.closedDays[date]
  if (closed?.uncounted) return <div className="callout warn"><span>Closed by {closed.by} at {money(closed.counted)} <b>without a count</b>. Reason: {closed.reason}.{s.user?.role === 'owner' ? ' To enter a real count, reopen this day.' : ''}</span></div>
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
  const pending = unclosedDays(s)
  const [date, setDate] = useState(pending[0] || t)
  const d = dayTill(s, date)
  const moves = s.movements.filter((m) => m.date === date && (m.from === 'till' || m.to === 'till'))
  const history = Object.entries(s.closedDays).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 12)
  return (
    <>
      <div className="topbar"><div><h1>Close the day</h1><div className="muted">Count the till, compare with the system, and lock the day</div></div>
        <div className="row"><div className="seg"><button className={date === addDays(t, -1) ? 'on' : ''} onClick={() => setDate(addDays(t, -1))}>Yesterday</button><button className={date === t ? 'on' : ''} onClick={() => setDate(t)}>Today</button></div>
          <input type="date" aria-label="Pick a date" max={t} value={date} onChange={(e) => setDate(e.target.value || t)} style={{ width: 150 }} /></div></div>
      <UnclosedNotice s={s} />
      {date === t && <CloseReminder s={s} />}
      <div className="tiles">
        <Tile kind="cash" label="Opening" value={money(d.opening)} sub={showDate(date)} />
        <Tile label="Cash in" value={money(d.inn)} />
        <Tile label="Cash out" value={money(d.out)} />
        <Tile kind="cash" label="Expected in till" value={money(d.closing)} sub="Opening + in - out" />
      </div>
      <Card title="Count and close"><CountForm s={s} date={date} />
        {!s.closedDays[date] && s.user?.role === 'owner' && <CloseUncounted date={date} />}
        {s.user?.role === 'owner' && <div className="row" style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <span className="muted small" style={{ flex: 1 }}>A short summary of this day for the owners' group.</span>
          <button className="btn sm" onClick={async () => { const ok = await copyDay(daySummaryText(s, date)); res(ok ? {} : { error: 'Could not copy.' }, 'Day summary copied.') }}>Copy day summary</button>
          <a className="btn sm" href={'https://wa.me/?text=' + encodeURIComponent(daySummaryText(s, date))} target="_blank" rel="noreferrer">Open in WhatsApp</a>
        </div>}
        {s.closedDays[date] && s.user?.role === 'owner' && <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={async () => res(await actions.reopenDay(date), 'Day reopened. Enter the count and close it again.')}>Reopen this day</button></div>}
      </Card>
      <Card title={`Till movements on ${shortDate(date)}`}>
        {moves.length ? <div className="tw"><table><thead><tr><th>What</th><th>From</th><th>To</th><th className="num">Amount</th></tr></thead>
          <tbody>{moves.map((m) => <tr key={m.id}><td>{m.note}</td><td>{nameOf(m.from)}</td><td>{nameOf(m.to)}</td><td className="num">{money(m.amount)}</td></tr>)}</tbody></table></div> : <div className="muted">No till movements.</div>}
      </Card>
      <Card title="Recent closes">
        <div className="tw"><table><thead><tr><th>Date</th><th className="num">Expected</th><th className="num">Counted</th><th className="num">Difference</th><th>Reason</th></tr></thead>
          <tbody>{history.map(([k, v]) => <tr key={k}><td>{shortDate(k)}</td><td className="num">{money(v.expected)}</td><td className="num">{money(v.counted)}</td><td className="num">{v.uncounted ? <Pill kind="warn">Not counted</Pill> : v.diff ? <Pill kind="bad">{money(v.diff)}</Pill> : <Pill kind="ok">Balanced</Pill>}</td><td>{v.reason}</td></tr>)}</tbody></table></div>
      </Card>
    </>
  )
}