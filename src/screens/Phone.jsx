import { useState } from 'react'
import { useDashData, Balances, Attention, Chart } from './Dashboard'
import { invoicesView, billsView, custodyBreakdown, nameOf } from '../lib/calc'
import { Card, Tile, StatusPill } from '../components'
import { money, shortDate, showDate } from '../lib/dates'
import { InstallHint } from '../pwa'
import DailyReport from './DailyReport'
import { PartyName } from '../party'

const TABS = [['home', 'Home'], ['cash', 'Cash'], ['owed', 'Owed'], ['sales', 'Sales'], ['report', 'Report']]

export default function Phone({ s, pwa }) {
  const [tab, setTab] = useState('home')
  const D = useDashData(s)
  const owners = ['ownerA', 'ownerB']
  const inv = invoicesView(s).filter((i) => i.balance > 0.005)
  const bills = billsView(s).filter((b) => b.balance > 0.005)
  const recent = invoicesView(s).slice(-12).reverse()
  return (
    <>
      <div className="ph-head"><div><b>Shop Cash</b><div className="small" style={{ opacity: .8 }}>{showDate(D.t)}</div></div><span className="pill info">View only</span></div>
      <div className="ph-body">
        {tab === 'home' && <>
          <div className="muted small">Total money <b style={{ color: 'var(--ink)' }}>AED {money(D.total)}</b></div>
          <div className="ph-grid"><Balances D={D} /></div>
          <Attention items={D.attention} />
          {pwa && <InstallHint pwa={pwa} />}
          <Card title="Last 14 days"><Chart D={D} /></Card>
        </>}
        {tab === 'cash' && owners.map((o) => { const b = custodyBreakdown(s, o); return (
          <Tile key={o} kind="cash" label={`${nameOf(o)} is carrying`} value={money((o === 'ownerA' ? D.a : D.b).bal)} sub={`Taken ${money(b.taken)}, deposited ${money(b.deposited)}, returned ${money(b.returned)}, spent ${money(b.spent)}, kept ${money(b.kept)}`} />) })}
        {tab === 'owed' && <>
          <Card title="Customers owe us"><div className="muted small">Total {money(D.owed.receivable)}</div>{inv.map((i) => <div key={i.id} className="list-row"><span><PartyName kind="customer" name={i.customer} /><br /><span className="muted small">Invoice {i.no}, due {shortDate(i.due)}</span></span><span style={{ textAlign: 'right' }}><b className="num">{money(i.balance)}</b><br /><StatusPill status={i.status} /></span></div>)}</Card>
          <Card title="We owe suppliers"><div className="muted small">Total {money(D.owed.payable)}</div>{bills.map((b) => <div key={b.id} className="list-row"><span><PartyName kind="supplier" name={b.supplier} /><br /><span className="muted small">Bill {b.no}, due {shortDate(b.due)}</span></span><span style={{ textAlign: 'right' }}><b className="num">{money(b.balance)}</b><br /><StatusPill status={b.status} /></span></div>)}</Card>
        </>}
        {tab === 'sales' && <Card title="Recent sales"><div className="muted small">Today {money(D.today.total)}, this month {money(D.month)}</div>{recent.map((i) => <div key={i.id} className="list-row"><span><PartyName kind="customer" name={i.customer} /><br /><span className="muted small">{shortDate(i.date)}, {i.type}</span></span><b className="num">{money(i.amount)}</b></div>)}</Card>}
        {tab === 'report' && <DailyReport s={s} compact />}
      </div>
      <nav className="ph-tabs" aria-label="Sections">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
    </>
  )
}