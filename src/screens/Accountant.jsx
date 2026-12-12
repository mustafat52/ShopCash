import { dayTill, salesOn } from '../lib/calc'
import { todayStr, money, showDate } from '../lib/dates'
import { Card, Tile } from '../components'
import { SaleForm, SalesTable } from './Sales'
import { CountForm, CloseReminder, UnclosedNotice } from './DayClose'

export default function Accountant({ s }) {
  const t = todayStr()
  const d = dayTill(s, t)
  const today = salesOn(s, t)
  return (
    <>
      <div className="topbar"><div><h1>Sales register, {showDate(t)}</h1><div className="muted">Record today's sales. The shop till figures update by themselves.</div></div></div>
      <UnclosedNotice s={s} />
      <CloseReminder s={s} count={<button type="button" className="btn sm" onClick={() => document.getElementById('endcount')?.scrollIntoView({ behavior: 'smooth' })}>Count the till</button>} />
      <div className="tiles">
        <Tile kind="cash" label="Shop till, opening" value={money(d.opening)} sub="Cash at the start of today" />
        <Tile kind="cash" label="Shop till, closing" value={money(d.closing)} sub="Opening plus today's cash movements" />
        <Tile small label="Sales today" value={money(today.total)} sub={`${today.rows.length} invoice(s)`} />
      </div>
      <SaleForm s={s} fixedDate />
      <Card title="Today's sales"><SalesTable rows={today.rows} empty="No sales recorded yet today." /></Card>
      <Card title="End of day count" id="endcount"><CountForm s={s} date={t} /></Card>
    </>
  )
}