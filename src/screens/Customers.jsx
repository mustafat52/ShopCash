import { useEffect, useMemo, useState } from 'react'
import { invoicesView, nameOf } from '../lib/calc'
import { todayStr, diffDays, money, shortDate, showDate, round2 } from '../lib/dates'
import { Card, Tile, StatusPill, Empty, useResult, ExportButton } from '../components'
import { printPage, html, copyText, reminderText, isUnnamed } from '../lib/export'
import { InvoicePanel } from './Sales'
import { PartyName, PartyDetails } from '../party'

function Statement({ s, name, all, onBack, onRenamed }) {
  const res = useResult()
  const today = todayStr()
  const shop = s.settings?.shop_name || ''
  const [showPaid, setShowPaid] = useState(false)
  const mine = all.filter((i) => i.customer === name).sort((a, b) => (a.date < b.date ? -1 : 1))
  const open = mine.filter((i) => i.balance > 0.005).sort((a, b) => (a.due < b.due ? -1 : 1))
  const ids = new Set(mine.map((i) => i.id))
  const noOf = Object.fromEntries(mine.map((i) => [i.id, i.no]))
  const payments = s.movements
    .map((m) => ({ m, parts: (m.alloc || []).filter((x) => x.type === 'invoice' && ids.has(x.id)) }))
    .filter((x) => x.parts.length)
    .sort((a, b) => (a.m.date < b.m.date ? 1 : a.m.date > b.m.date ? -1 : b.m.id - a.m.id))
  const owed = round2(open.reduce((a, i) => a + i.balance, 0))
  const overdue = round2(open.filter((i) => i.due < today).reduce((a, i) => a + i.balance, 0))
  const msg = reminderText(shop, name, open, today)
  const shown = showPaid ? mine : open

  const print = () => {
    const rows = open.map((i) => `<tr><td>${html(i.no)}</td><td>${html(showDate(i.date))}</td><td>${html(showDate(i.due))}</td><td class="num">${html(money(i.amount))}</td><td class="num">${html(money(round2(i.paid + (i.discount || 0))))}</td><td class="num">${html(money(i.balance))}</td></tr>`).join('')
    const body = `<div class="top"><div><h1>${html(shop || 'Statement')}</h1><div class="muted">${html(s.settings?.shop_contact || '')}</div></div><div style="text-align:right"><div class="big">Statement of account</div><div class="muted">${html(showDate(today))}</div></div></div>
      <div class="box"><div class="muted">Customer</div><div class="big" style="font-size:17px">${html(name)}</div></div>
      <table><thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th class="num">Amount</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead><tbody>${rows}<tr class="tot"><td colspan="5">Total outstanding</td><td class="num">${html(money(owed))}</td></tr></tbody></table>
      ${overdue > 0 ? `<p class="muted">Of which overdue: ${html(money(overdue))}</p>` : ''}<div class="foot">Please contact us if anything on this statement looks different from your records.</div>`
    if (!printPage(`Statement ${name}`, body)) res({ error: 'Your browser blocked the print window. Allow pop-ups for this site and try again.' })
  }

  return (
    <>
      <div className="topbar"><div><h1>{isUnnamed(name) ? 'Cash customer (no name)' : name}</h1><div className="muted">Statement of account</div></div><div className="row"><button className="btn" onClick={onBack}>Back to all customers</button></div></div>
      {!isUnnamed(name) && <Card title="Customer details"><PartyDetails s={s} kind="customer" name={name} onRenamed={onRenamed} /></Card>}
      <div className="tiles">
        <Tile kind={owed ? 'neg' : 'pos'} label="Total owed" value={money(owed)} sub={`${open.length} open invoice${open.length === 1 ? '' : 's'}`} />
        <Tile label="Overdue" value={money(overdue)} sub={overdue ? 'Needs a reminder' : 'Nothing overdue'} subClass={overdue ? 'bad' : 'ok'} />
        <Tile label="Invoiced in total" value={money(round2(mine.reduce((a, i) => a + i.amount, 0)))} sub={`${mine.length} invoice${mine.length === 1 ? '' : 's'}`} />
      </div>
      {open.length > 0 && (
        <Card title="Reminder message" right="Copy it and send it on WhatsApp">
          <div className="msgbox">{msg}</div>
          <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
            <button className="btn" onClick={print}>Print statement</button>
            <button className="btn" onClick={async () => res((await copyText(msg)) ? {} : { error: 'Could not copy. Select the text and copy it by hand.' }, 'Message copied.')}>Copy message</button>
            <a className="btn primary" href={'https://wa.me/?text=' + encodeURIComponent(msg)} target="_blank" rel="noreferrer">Open in WhatsApp</a>
          </div>
        </Card>
      )}
      <Card title={showPaid ? 'All invoices' : 'Open invoices'} right={<span className="row" style={{ gap: 10 }}><button className="linkbtn" onClick={() => setShowPaid(!showPaid)}>{showPaid ? 'Show open only' : 'Include paid invoices'}</button><ExportButton name={`statement-${name}`} rows={shown} columns={[['Invoice', (i) => i.no], ['Date', (i) => i.date], ['Due', (i) => i.due], ['Amount', (i) => i.amount], ['Paid', (i) => i.paid], ['Discount', (i) => i.discount || 0], ['Balance', (i) => i.balance], ['Status', (i) => i.status]]} /></span>}>
        {shown.length ? (
          <div className="tw"><table>
            <thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th className="num">Amount</th><th className="num">Paid</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th></tr></thead>
            <tbody>{shown.map((i) => <tr key={i.id}><td>{i.no}</td><td>{shortDate(i.date)}</td><td>{shortDate(i.due)}</td><td className="num">{money(i.amount)}</td><td className="num">{money(i.paid)}</td><td className="num">{i.discount ? money(i.discount) : ''}</td><td className="num">{money(i.balance)}</td><td><StatusPill status={i.status} /></td></tr>)}</tbody>
          </table></div>
        ) : <Empty>Nothing owed. Every invoice is paid.</Empty>}
        <div className="muted small" style={{ marginTop: 10 }}>To take a payment, open the invoice on the Sales page. It is saved there against the right invoice.</div>
      </Card>
      <Card title="Payments received">
        {payments.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Against</th><th>Into</th><th className="num">Amount</th></tr></thead>
            <tbody>{payments.slice(0, 60).map(({ m, parts }) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{parts.map((p) => `Invoice ${noOf[p.id]}`).join(', ')}</td><td>{nameOf(m.to)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td className="num">{money(parts.reduce((a, p) => a + p.amount, 0))}</td></tr>)}</tbody>
          </table></div>
        ) : <Empty>No payments yet.</Empty>}
      </Card>
    </>
  )
}

const label = (n) => (isUnnamed(n) ? 'Cash customer (no name)' : n)

export default function Customers({ s, param, go }) {
  const today = todayStr()
  const all = useMemo(() => invoicesView(s), [s])
  const [view, setView] = useState('invoice')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(null)
  useEffect(() => { if (param) setPick(decodeURIComponent(param)) }, [param])
  const [openId, setOpenId] = useState(null)
  const [st, setSt] = useState('Open')
  const [withZero, setWithZero] = useState(false)
  const typed = q.trim()
  const found = typed ? all.find((i) => i.no.toLowerCase() === typed.toLowerCase()) : null   // exact invoice number typed

  const customers = useMemo(() => {
    const by = {}
    for (const i of all) {
      const c = (by[i.customer] ||= { name: i.customer, owed: 0, overdue: 0, open: 0, oldest: '', invoices: 0 })
      c.invoices += 1
      if (i.balance > 0.005) { c.owed = round2(c.owed + i.balance); c.open += 1; if (i.due < today) c.overdue = round2(c.overdue + i.balance); if (!c.oldest || i.due < c.oldest) c.oldest = i.due }
    }
    return Object.values(by).sort((a, b) => b.overdue - a.overdue || b.owed - a.owed || a.name.localeCompare(b.name))
  }, [all, today])

  if (pick) return <Statement s={s} name={pick} all={all} onBack={() => (param ? go('customers') : setPick(null))} onRenamed={(n) => (param ? go('customer/' + encodeURIComponent(n)) : setPick(n))} />

  const match = (i) => !typed || `${i.no} ${i.customer}`.toLowerCase().includes(typed.toLowerCase())
  const FILTERS = [['Open', (i) => i.balance > 0.005], ['Overdue', (i) => i.balance > 0.005 && i.due < today], ['All invoices', () => true]]
  const byQuery = all.filter(match)
  const counts = Object.fromEntries(FILTERS.map(([k, fn]) => [k, byQuery.filter(fn).length]))
  const invRows = byQuery.filter(FILTERS.find(([k]) => k === st)[1]).sort((a, b) => (a.balance > 0.005) === (b.balance > 0.005) ? (a.due < b.due ? -1 : 1) : a.balance > 0.005 ? -1 : 1)
  const custRows = customers.filter((c) => (withZero || c.owed > 0.005) && (!typed || c.name.toLowerCase().includes(typed.toLowerCase())))
  const totalOwed = round2(all.reduce((a, i) => a + Math.max(i.balance, 0), 0)), lateRows = all.filter((i) => i.balance > 0.005 && i.due < today)
  const totalLate = round2(lateRows.reduce((a, i) => a + i.balance, 0))
  return (
    <>
      <div className="topbar"><div><h1>Customers and invoices</h1><div className="muted">Who owes us, how late it is, and a ready reminder. Works with an invoice number, with or without a customer name.</div></div></div>
      <div className="tiles">
        <Tile kind="neg" label="Customers owe us" value={money(totalOwed)} sub={`${all.filter((i) => i.balance > 0.005).length} open invoice(s)`} />
        <Tile label="Overdue" value={money(totalLate)} sub={totalLate ? `${lateRows.length} invoice(s) to chase` : 'Nothing overdue'} subClass={totalLate ? 'bad' : 'ok'} />
      </div>

      <Card title="Find by invoice number" right="Type the number to see everything about that invoice">
        <div className="find">
          <input type="search" list="all-invoice-nos" autoComplete="off" placeholder="Invoice number, or part of a customer name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Invoice number or customer" />
          <datalist id="all-invoice-nos">{all.slice(-200).map((i) => <option key={i.id} value={i.no}>{`${label(i.customer)}, ${money(i.amount)}`}</option>)}</datalist>
        </div>
        {found && (
          <div className="invcard" style={{ marginTop: 12 }}>
            <div><span className="muted small">Invoice {found.no}, {shortDate(found.date)}</span><b><PartyName kind="customer" name={found.customer}>{label(found.customer)}</PartyName></b></div>
            <div><span className="muted small">Amount, {found.type}</span><b>{money(found.amount)}</b></div>
            <div><span className="muted small">Received{found.discount ? ' + discount' : ''}</span><b>{money(round2(found.paid + (found.discount || 0)))}</b></div>
            <div><span className="muted small">{found.balance > 0.005 ? `Still owed, due ${shortDate(found.due)}` : 'Balance'}</span><b className={found.balance > 0.005 ? 'warnc' : 'ok'}>{found.balance > 0.005 ? money(found.balance) : 'Paid in full'}</b></div>
            <div style={{ gridColumn: '1 / -1' }} className="row"><StatusPill status={found.status} /><span style={{ flex: 1 }} /><button className="btn primary" onClick={() => setOpenId(found.id)}>Open invoice {found.no}</button></div>
          </div>
        )}
        {typed && !found && /^\d+$/.test(typed) && !byQuery.length && <div className="callout warn" style={{ marginTop: 12 }}><span>No invoice numbered <b>{typed}</b>.</span></div>}
      </Card>

      <Card title={view === 'invoice' ? 'Invoices' : 'Customers'} right={<span className="row" style={{ gap: 10 }}><Tabsy value={view} onChange={setView} />
        {view === 'invoice'
          ? <ExportButton name="invoices-owed" rows={invRows} columns={[['Invoice', (i) => i.no], ['Customer', (i) => label(i.customer)], ['Date', (i) => i.date], ['Due', (i) => i.due], ['Amount', (i) => i.amount], ['Balance', (i) => i.balance], ['Status', (i) => i.status]]} />
          : <ExportButton name="customers" rows={custRows} columns={[['Customer', (c) => label(c.name)], ['Open invoices', (c) => c.open], ['Owed', (c) => c.owed], ['Overdue', (c) => c.overdue], ['Oldest due date', (c) => c.oldest]]} />}</span>}>
        {view === 'invoice' ? (
          <>
            <div className="chips" role="group" aria-label="Which invoices">{FILTERS.map(([k]) => <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => setSt(k)}>{k} <span className="n">{counts[k]}</span></button>)}</div>
            {invRows.length ? (
              <div className="tw" style={{ marginTop: 10 }}><table>
                <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th><th className="num">Owed</th><th>Late by</th><th>Status</th></tr></thead>
                <tbody>{invRows.slice(0, 100).map((i) => {
                  const late = i.balance > 0.005 ? diffDays(today, i.due) : 0
                  return (
                    <tr key={i.id} className="cust-row" onClick={() => setOpenId(i.id)}>
                      <td><button type="button" className="linkbtn invno" onClick={(e) => { e.stopPropagation(); setOpenId(i.id) }} aria-label={`Open invoice ${i.no}`}>{i.no}</button></td>
                      <td>{isUnnamed(i.customer) ? <span className="muted">No name</span> : <PartyName kind="customer" name={i.customer} />}</td><td>{shortDate(i.date)}</td><td>{shortDate(i.due)}</td>
                      <td className="num">{i.balance > 0.005 ? money(i.balance) : ''}</td><td className={late > 0 ? 'bad' : 'muted'}>{late > 0 ? `${late} day${late === 1 ? '' : 's'}` : ''}</td><td><StatusPill status={i.status} /></td>
                    </tr>
                  )
                })}</tbody>
              </table></div>
            ) : <Empty>{typed ? `No invoice matches "${typed}".` : st === 'Overdue' ? 'Nothing is overdue.' : st === 'Open' ? 'No invoice has a balance right now.' : 'No invoices yet.'}</Empty>}
          </>
        ) : (
          <>
            <div className="chips" role="group" aria-label="Which customers"><button type="button" className={!withZero ? 'on' : ''} aria-pressed={!withZero} onClick={() => setWithZero(false)}>Owing us</button><button type="button" className={withZero ? 'on' : ''} aria-pressed={withZero} onClick={() => setWithZero(true)}>Everyone</button></div>
            {custRows.length ? (
              <div className="tw" style={{ marginTop: 10 }}><table>
                <thead><tr><th>Customer</th><th className="num">Open invoices</th><th className="num">Owed</th><th className="num">Overdue</th><th>Oldest due</th><th /></tr></thead>
                <tbody>{custRows.map((c) => (
                  <tr key={c.name} className="cust-row" onClick={() => setPick(c.name)}>
                    <td><button type="button" className="linkbtn invno" onClick={(e) => { e.stopPropagation(); setPick(c.name) }}>{label(c.name)}</button></td>
                    <td className="num">{c.open}</td><td className="num">{money(c.owed)}</td><td className={`num ${c.overdue ? 'bad' : ''}`}>{c.overdue ? money(c.overdue) : ''}</td><td>{c.oldest ? shortDate(c.oldest) : ''}</td>
                    <td>{c.overdue > 0 ? <span className="tag can">Overdue</span> : c.owed > 0 ? <span className="tag">Open</span> : <span className="tag ok">Settled</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <Empty>{typed ? `No customer matches "${typed}".` : withZero ? 'No customers yet.' : 'No customer owes anything right now.'}</Empty>}
            <div className="muted small" style={{ marginTop: 10 }}>Sales without a customer name are grouped as "Cash customer (no name)". Use the Invoices view to follow them up one by one.</div>
          </>
        )}
      </Card>
      {openId != null && <InvoicePanel s={s} id={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}

const Tabsy = ({ value, onChange }) => (
  <div className="seg" role="tablist">
    {[['invoice', 'By invoice'], ['customer', 'By customer']].map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}
  </div>
)