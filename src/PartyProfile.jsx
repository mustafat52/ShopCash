import { useEffect, useRef, useState } from 'react'
import { invoicesView, billsView, nameOf } from './lib/calc'
import { money, shortDate, round2 } from './lib/dates'
import { Tile, StatusPill, Empty } from './components'
import { normName } from './lib/names'
import { useParty, PartyDetails } from './party'
import { InvoicePanel } from './screens/Sales'
import { BillPanel } from './screens/Purchases'

/** One customer or supplier in full, opened by clicking their name anywhere:
 *  their details (editable), totals, every invoice/bill, and every payment.
 *  Tapping an invoice/bill number opens the existing invoice/bill view on top. */
export default function PartyProfile({ s }) {
  const ctx = useParty()
  const [openId, setOpenId] = useState(null)
  const closeBtn = useRef(null)
  const party = ctx?.party
  useEffect(() => { setOpenId(null); if (party) closeBtn.current?.focus() }, [party?.kind, party?.name])   // eslint-disable-line
  useEffect(() => {
    if (!party) return
    const k = (e) => { if (e.key === 'Escape' && openId == null) ctx.close() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [party, openId])   // eslint-disable-line
  if (!party) return null

  const { kind, name } = party
  const cust = kind === 'customer'
  const word = cust ? 'Invoice' : 'Bill'
  const items = (cust ? invoicesView(s) : billsView(s)).filter((x) => normName(cust ? x.customer : x.supplier) === normName(name))
  const shownName = items.length ? (cust ? items[0].customer : items[0].supplier) : name
  const ids = new Set(items.map((x) => x.id))
  const noOf = Object.fromEntries(items.map((x) => [x.id, x.no]))
  const payments = (s.movements || [])
    .map((m) => ({ m, parts: (m.alloc || []).filter((a) => a.type === (cust ? 'invoice' : 'bill') && ids.has(a.id)) }))
    .filter((x) => x.parts.length)
    .sort((a, b) => (a.m.date < b.m.date ? 1 : a.m.date > b.m.date ? -1 : b.m.id - a.m.id))
  const cheques = cust ? [] : (s.cheques || []).filter((c) => normName(c.supplier) === normName(name))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
  const sum = (f) => round2(items.reduce((a, x) => a + f(x), 0))
  const billed = sum((x) => x.amount), paid = sum((x) => x.paid)
  const due = sum((x) => Math.max(x.balance, 0)), overdue = sum((x) => (x.status === 'Overdue' ? Math.max(x.balance, 0) : 0))
  const openCount = items.filter((x) => x.balance > 0.005).length
  const fullPage = (cust ? '#/customer/' : '#/supplier/') + encodeURIComponent(shownName)

  return (
    <>
      <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) ctx.close() }}>
        <div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="pp-title">
          <div className="row between" style={{ alignItems: 'flex-start' }}>
            <div>
              <h2 id="pp-title" style={{ margin: 0 }}>{shownName}</h2>
              <div className="muted small">{cust ? 'Customer' : 'Supplier'} · {items.length} {word.toLowerCase()}{items.length === 1 ? '' : 's'}{openCount ? `, ${openCount} still open` : ''}</div>
            </div>
            <button type="button" className="btn sm" ref={closeBtn} onClick={ctx.close}>Close</button>
          </div>

          <div style={{ marginTop: 14 }}>
            <PartyDetails s={s} kind={kind} name={shownName} onRenamed={(n) => ctx.setParty({ kind, name: n })} />
          </div>

          <div className="tiles" style={{ marginTop: 14 }}>
            <Tile small label={cust ? 'Invoiced in total' : 'Billed in total'} value={money(billed)} />
            <Tile small label={cust ? 'Received' : 'Paid'} value={money(paid)} sub={`${payments.length} payment${payments.length === 1 ? '' : 's'}`} />
            <Tile small kind={due ? 'neg' : 'pos'} label={cust ? 'Still owed to us' : 'We still owe'} value={money(due)} sub={openCount ? `${openCount} open ${word.toLowerCase()}${openCount === 1 ? '' : 's'}` : 'Nothing open'} />
            <Tile small label="Overdue" value={money(overdue)} sub={overdue ? 'Past the due date' : 'Nothing overdue'} subClass={overdue ? 'bad' : 'ok'} />
          </div>

          <h3 style={{ margin: '18px 0 6px', fontSize: 14 }}>All {word.toLowerCase()}s</h3>
          {items.length ? (
            <div className="tw"><table className="stack-tbl">
              <thead><tr><th>{word}</th><th>Date</th><th>Due</th><th className="num">Amount</th><th className="num">{cust ? 'Received' : 'Paid'}</th><th className="num">Balance</th><th>Status</th></tr></thead>
              <tbody>{items.map((x) => (
                <tr key={x.id}>
                  <td data-label={word}><button type="button" className="linkbtn invno" onClick={() => setOpenId(x.id)} aria-label={`Open ${word.toLowerCase()} ${x.no}`}>{x.no}</button></td>
                  <td data-label="Date">{shortDate(x.date)}</td>
                  <td data-label="Due">{shortDate(x.due)}</td>
                  <td className="num" data-label="Amount">{money(x.amount)}</td>
                  <td className="num" data-label={cust ? 'Received' : 'Paid'}>{money(x.paid)}</td>
                  <td className="num" data-label="Balance"><b>{money(x.balance)}</b></td>
                  <td data-label="Status"><StatusPill status={x.status} /></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty>No {word.toLowerCase()}s for {shownName} yet.</Empty>}

          <h3 style={{ margin: '18px 0 6px', fontSize: 14 }}>{cust ? 'Payments received' : 'Payments made'}</h3>
          {payments.length ? (
            <>
              <div className="tw"><table className="stack-tbl">
                <thead><tr><th>Date</th><th>Against</th><th>{cust ? 'Into' : 'From'}</th><th className="num">Amount</th></tr></thead>
                <tbody>{payments.slice(0, 60).map(({ m, parts }) => (
                  <tr key={m.id}>
                    <td data-label="Date">{shortDate(m.date)}</td>
                    <td data-label="Against">{parts.map((p) => `${word} ${noOf[p.id]}`).join(', ')}</td>
                    <td data-label={cust ? 'Into' : 'From'}>{nameOf(cust ? m.to : m.from)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td>
                    <td className="num" data-label="Amount">{money(round2(parts.reduce((a, p) => a + p.amount, 0)))}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {payments.length > 60 && <div className="muted small" style={{ marginTop: 8 }}>Showing the latest 60 of {payments.length} payments. The full page has them all.</div>}
            </>
          ) : <Empty>{cust ? 'No payments received yet.' : 'No payments made yet.'}</Empty>}

          {cheques.length > 0 && (
            <>
              <h3 style={{ margin: '18px 0 6px', fontSize: 14 }}>Cheques issued</h3>
              <div className="tw"><table className="stack-tbl">
                <thead><tr><th>Cheque</th><th>Date</th><th className="num">Amount</th><th>Status</th></tr></thead>
                <tbody>{cheques.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Cheque"><b>{c.no}</b></td>
                    <td data-label="Date">{shortDate(c.date)}</td>
                    <td className="num" data-label="Amount">{money(c.amount)}</td>
                    <td data-label="Status">{c.clearedOn ? <span className="ok">Cleared {shortDate(c.clearedOn)}</span> : <span className="warnc">Waiting to clear</span>}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </>
          )}

          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <a className="btn" href={fullPage} onClick={ctx.close}>Open full page</a>
            <button type="button" className="btn primary" onClick={ctx.close}>Done</button>
          </div>
        </div>
      </div>
      {openId != null && (cust
        ? <InvoicePanel s={s} id={openId} onClose={() => setOpenId(null)} />
        : <BillPanel s={s} id={openId} onClose={() => setOpenId(null)} />)}
    </>
  )
}
