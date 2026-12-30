import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, nextInvoiceNo } from '../lib/data'
import { invoicesView, searchTotals, nameOf } from '../lib/calc'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, KV, Tile, useResult, Empty, ReasonDialog, EntryActions, ExportButton } from '../components'
import { printPage, html, copyText, reminderText, isUnnamed } from '../lib/export'
import { exactName, similarNames, uniqueNames } from '../lib/names'
import { Settle } from './Settle'
import { PartyName } from '../party'

export const CASH_CUSTOMER = 'Cash customer'

/** One form, one entry: records the sale and the money received. Used by owners and the accountant. */
export function SaleForm({ s, fixedDate = false, onSaved }) {
  const res = useResult()
  const today = todayStr()
  const customers = useMemo(() => uniqueNames((s.acctView?.customers || s.invoices.map((i) => i.customer)).filter((c) => !isUnnamed(c))), [s.invoices, s.acctView])
  const blank = () => ({ date: today, no: nextInvoiceNo(s), customer: '', type: 'Cash', amount: '', terms: '30', received: '', mode: 'Cash', method: 'Transfer', discount: '', remarks: '' })
  const [f, setF] = useState(blank)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amount = parseFloat(f.amount) || 0
  const discount = parseFloat(f.discount) || 0
  const due = Math.max(round2(amount - discount), 0)
  // "Received now" fills itself with amount minus discount until someone types in it (Credit starts at nothing received).
  const auto = f.received === ''
  const received = auto ? (f.type === 'Credit' ? 0 : due) : parseFloat(f.received) || 0
  const shownReceived = auto ? (f.type === 'Credit' || !amount ? '' : String(due)) : f.received
  // Paying less than the amount turns the sale into Credit by itself: the rest is owed and has to be followed up by name.
  const autoCredit = f.type !== 'Credit' && amount > 0 && !auto && received < due - 0.005
  const type = autoCredit ? 'Credit' : f.type
  const owedLeft = Math.max(round2(due - received), 0)
  const mode = f.type === 'POS' || f.type === 'Bank' ? 'Bank' : f.type === 'Cash' ? 'Cash' : f.mode   // where the money landed
  const named = !isUnnamed(f.customer)
  const nameShown = type === 'Credit' && !named ? '' : f.customer
  const near = type === 'Credit' || named ? similarNames(f.customer, customers) : []
  const matched = named ? exactName(f.customer, customers) : null
  const chooseType = (t) => setF((p) => ({ ...p, type: t, terms: t === 'Credit' ? p.terms || '30' : p.terms, customer: isUnnamed(p.customer) ? '' : p.customer }))
  const setName = (v) => set('customer', v)

  const submit = async (e) => {
    e.preventDefault()
    if (!(amount > 0)) { res({ error: 'Enter the sale amount.' }); return }
    if (received > due + 0.005) { res({ error: `Received ${money(received)} is more than the amount after discount (${money(due)}).` }); return }
    if (type === 'Credit' && owedLeft > 0.005 && !named) { res({ error: "Enter the customer's name. A sale that is not paid in full is followed up by name." }); return }
    const no = f.no.trim() || nextInvoiceNo(s)
    const rec = type === 'Credit' && auto ? 0 : received
    const name = matched || (named ? f.customer.trim() : CASH_CUSTOMER)
    const r = await actions.addSale({ date: f.date, no, customer: name, type, amount, terms: f.terms, received: rec, mode, remarks: f.remarks, discount, method: f.type === 'POS' ? 'POS' : mode === 'Bank' ? f.method : null })
    if (res(r, `Sale ${no} saved. ${rec > 0 ? `${money(rec)} went into the ${mode === 'Bank' ? 'bank' : 'till'}.` : 'Nothing received yet.'}${owedLeft > 0.005 ? ` ${money(owedLeft)} is owed by ${name}.` : ''}`)) {
      setF({ ...blank(), no: String(parseInt(no, 10) + 1), date: f.date })
      onSaved?.()
    }
  }

  return (
    <Card title="Record a sale">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Date" id="sf-date"><input id="sf-date" type="date" value={f.date} max={today} disabled={fixedDate} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Invoice no." id="sf-no"><input id="sf-no" value={f.no} onChange={(e) => set('no', e.target.value)} /></Field>
          <Field label="Sale type" id="sf-type">
            <select id="sf-type" value={type} onChange={(e) => chooseType(e.target.value)}>
              <option value="Cash">Cash</option><option value="POS">POS (card)</option><option value="Bank">Bank (transfer or cheque)</option><option value="Credit">Credit (pays later)</option>
            </select>
          </Field>
          <Field label={type === 'Credit' ? "Customer name (required)" : 'Customer'} id="sf-cust">
            <input id="sf-cust" list="customers" autoComplete="off" placeholder={type === 'Credit' ? 'Who owes this?' : CASH_CUSTOMER} value={nameShown} onChange={(e) => setName(e.target.value)} />
            <datalist id="customers">{customers.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Amount (AED)" id="sf-amt"><input id="sf-amt" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          <Field label="Discount given" id="sf-disc"><input id="sf-disc" inputMode="decimal" placeholder="0.00" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
          <Field label="Received now" id="sf-rec"><input id="sf-rec" inputMode="decimal" placeholder={type === 'Credit' ? '0.00' : 'Fills in by itself'} value={shownReceived} onChange={(e) => set('received', e.target.value)} /></Field>
          {type === 'Credit' && <Field label="Credit terms (days)" id="sf-terms"><input id="sf-terms" inputMode="numeric" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>}
          {f.type === 'Credit' && received > 0 && <Field label="Part received in" id="sf-mode"><select id="sf-mode" value={f.mode} onChange={(e) => set('mode', e.target.value)}><option value="Cash">Cash (till)</option><option value="Bank">Bank</option></select></Field>}
          {mode === 'Bank' && f.type !== 'POS' && received > 0 && <Field label="Bank method" id="sf-method"><select id="sf-method" value={f.method} onChange={(e) => set('method', e.target.value)}><option>Transfer</option><option>Cheque</option></select></Field>}
          <Field label="Remarks" id="sf-rem"><input id="sf-rem" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
        </div>
        {autoCredit && <div className="callout warn"><span>The customer is paying {money(received)} of {money(due)}, so this sale is saved as <b>Credit</b>. <b>{money(owedLeft)}</b> will be owed{named ? <> by <b>{matched || f.customer.trim()}</b></> : ', so enter the customer\'s name above'}.</span></div>}
        {type === 'Credit' && !autoCredit && owedLeft > 0.005 && !named && <div className="callout warn"><span>Enter the customer's name so the balance of {money(owedLeft)} can be followed up.</span></div>}
        {named && !matched && near.length > 0 && <div className="callout info"><span>This name is new. Did you mean {near.map((n, i) => <span key={n}>{i ? ', ' : ''}<button type="button" className="linkbtn" onClick={() => setName(n)}>{n}</button></span>)}? Pick it to avoid a second profile for the same person.</span></div>}
        <div className="row between">
          <div className="muted small" style={{ maxWidth: '62ch' }}>
            One entry records the sale and the money received. Cash goes into the till. Card, bank transfers and cheques go to the bank. A customer who gives no name is a "{CASH_CUSTOMER}".
          </div>
          <button className="btn primary" type="submit">Save sale</button>
        </div>
      </form>
    </Card>
  )
}

/** A discount is for settling what is still owed. Once an item is fully paid it is shown as plain text and cannot be changed. */
export function DiscountCell({ kind, item }) {
  const res = useResult()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState('')
  const current = item.discount || 0
  const text = current ? money(current) : ''
  if (item.balance <= 0.005) return <span>{text}</span>
  if (!edit) return <span>{text} <button className="linkbtn" onClick={() => { setV(current || ''); setEdit(true) }}>{current ? 'Give more' : 'Give discount'}</button></span>
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input style={{ width: 90 }} inputMode="decimal" autoFocus aria-label="Total discount for this item" placeholder={`Up to ${money(round2(current + item.balance))}`} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn sm" onClick={async () => { if (res(await actions.setDiscount({ kind, id: item.id, amount: parseFloat(v) || 0 }), 'Discount saved.')) setEdit(false) }}>Save</button>
      <button className="btn sm" onClick={() => setEdit(false)}>Cancel</button>
    </span>
  )
}

/** A clean printed invoice. The shop name and contact line come from Setup. */
export function printInvoice(s, inv, payments) {
  const shop = html(s.settings?.shop_name || 'Invoice'), contact = html(s.settings?.shop_contact || '')
  const rows = payments.map(({ m, a }) => `<tr><td>${html(shortDate(m.date))}</td><td>${html(nameOf(m.to))}${m.method ? ', ' + html(m.method.toLowerCase()) : ''}</td><td class="num">${html(money(a))}</td></tr>`).join('')
  const owed = inv.balance > 0.005
  const body = `<div class="top"><div><h1>${shop}</h1><div class="muted">${contact}</div></div><div style="text-align:right"><div class="big">Invoice ${html(inv.no)}</div><div class="muted">${html(shortDate(inv.date))}</div></div></div>
    <div class="box"><div class="muted">Billed to</div><div class="big" style="font-size:17px">${html(inv.customer)}</div>${inv.type === 'Credit' ? `<div class="muted">Credit terms ${inv.terms} days, due ${html(shortDate(inv.due))}</div>` : `<div class="muted">${html(inv.type)} sale</div>`}</div>
    <table><tbody><tr><td>Invoice amount</td><td class="num">${html(money(inv.amount))}</td></tr>
    ${inv.discount ? `<tr><td>Discount</td><td class="num">- ${html(money(inv.discount))}</td></tr>` : ''}
    <tr><td>Received</td><td class="num">- ${html(money(inv.paid))}</td></tr>
    <tr class="tot"><td>${owed ? 'Balance to pay' : 'Balance'}</td><td class="num">${html(money(inv.balance))}</td></tr></tbody></table>
    ${!owed ? '<p><span class="paid">PAID IN FULL</span></p>' : ''}
    ${payments.length ? `<h2>Payments received</h2><table><thead><tr><th>Date</th><th>Received into</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    ${inv.remarks ? `<h2>Remarks</h2><div>${html(inv.remarks)}</div>` : ''}
    <div class="foot">Thank you for your business.</div>`
  return printPage(`Invoice ${inv.no}`, body)
}

/** One invoice in full: details, the payments received against it, and (while money is still owed) receive a payment or give a discount. */
export function EditInvoice({ s, inv, onDone, customers: given }) {
  const res = useResult()
  const own = useMemo(() => uniqueNames((s.invoices || []).map((i) => i.customer).filter((c) => !isUnnamed(c))), [s.invoices])
  const customers = given || own
  const [f, setF] = useState({ customer: isUnnamed(inv.customer) ? '' : inv.customer, amount: String(inv.amount), discount: inv.discount ? String(inv.discount) : '', terms: String(inv.terms || 30), remarks: inv.remarks || '', reason: '' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amount = parseFloat(f.amount) || 0, discount = parseFloat(f.discount) || 0
  const left = round2(amount - discount - inv.paid)
  const named = !isUnnamed(f.customer)
  const tooLow = left < -0.005
  const needName = left > 0.005 && !named
  const near = named ? similarNames(f.customer, customers) : []
  const matched = named ? exactName(f.customer, customers) : null
  const ok = amount > 0 && !tooLow && !needName && f.reason.trim()
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.editInvoice({ id: inv.id, customer: matched || (named ? f.customer.trim() : CASH_CUSTOMER), amount, discount, terms: f.terms, remarks: f.remarks, reason: f.reason })
    if (res(r, `Invoice ${inv.no} updated.`)) onDone()
  }
  return (
    <form className="stack" onSubmit={save} style={{ marginTop: 16, padding: 14, border: '1px solid var(--line)', borderRadius: 10 }}>
      <h3 style={{ margin: 0, fontSize: 14 }}>Edit invoice {inv.no}</h3>
      <div className="muted small">Already received on this invoice: {money(inv.paid)}. That money stays where it was recorded. The date and number cannot be changed; if either is wrong, cancel the sale and enter it again.</div>
      <div className="fgrid">
        <Field label="Customer" id="ei-c"><input id="ei-c" list="ei-names" autoComplete="off" placeholder={CASH_CUSTOMER} value={f.customer} onChange={(e) => set('customer', e.target.value)} /><datalist id="ei-names">{customers.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Sale amount (AED)" id="ei-a"><input id="ei-a" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
        <Field label="Discount (AED)" id="ei-d"><input id="ei-d" inputMode="decimal" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
        <Field label="Credit terms (days)" id="ei-t"><input id="ei-t" inputMode="numeric" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>
      </div>
      <Field label="Remarks" id="ei-r"><input id="ei-r" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
      {near.length > 0 && !matched && <div className="callout"><span>Did you mean {near[0]}? <button type="button" className="linkbtn" onClick={() => set('customer', near[0])}>Use {near[0]}</button></span></div>}
      {tooLow && <div className="callout bad"><span>{money(inv.paid)} has already been received, so the amount after discount cannot be below that. If a payment was wrong, reverse it first.</span></div>}
      {needName && <div className="callout bad"><span>{money(left)} will still be owed, so the customer's name is needed to follow it up.</span></div>}
      {!tooLow && !needName && amount > 0 && <div className="muted small">After this change the invoice will owe {money(Math.max(left, 0))}.{left > 0.005 && inv.type !== 'Credit' ? ' It will become a Credit sale.' : ''}</div>}
      <Field label="Why is this being changed? (kept in the activity log)" id="ei-w"><input id="ei-w" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="For example: wrong amount typed" /></Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary" disabled={!ok}>Save changes</button>
      </div>
    </form>
  )
}

export function InvoicePanel({ s, id, onClose }) {
  const res = useResult()
  const inv = invoicesView(s).find((i) => i.id === id)
  const today = todayStr()
  const [f, setF] = useState({ amount: '', date: today, mode: 'Cash', method: 'Transfer' })
  const first = useRef(null)
  const [cancelling, setCancelling] = useState(false)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    first.current?.focus()
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  if (!inv) return null
  const payments = s.movements
    .map((m) => ({ m, a: (m.alloc || []).filter((x) => x.type === 'invoice' && x.id === inv.id).reduce((t, x) => t + x.amount, 0) }))
    .filter((x) => x.a > 0)
    .sort((x, y) => (x.m.date < y.m.date ? -1 : x.m.date > y.m.date ? 1 : x.m.id - y.m.id))
  const owed = inv.balance > 0.005
  const amt = parseFloat(f.amount) || 0
  const tooMuch = amt > inv.balance + 0.005
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.receivePaymentManual({ date: f.date, customer: inv.customer, mode: f.mode, method: f.mode === 'Bank' ? f.method : null, lines: [{ id: inv.id, amount: amt }] })
    if (res(r, `Payment of ${money(amt)} recorded against invoice ${inv.no}.`)) setF({ ...f, amount: '' })
  }
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="ip-title">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div><h2 id="ip-title" style={{ margin: 0 }}>Invoice {inv.no}, <PartyName kind="customer" name={inv.customer} /></h2><div className="muted small">{shortDate(inv.date)} · {inv.type}{inv.type === 'Credit' ? `, ${inv.terms} days` : ''}</div></div>
          <div className="row"><StatusPill status={inv.status} /><button type="button" className="btn sm" onClick={() => { if (!printInvoice(s, inv, payments)) res({ error: 'Your browser blocked the print window. Allow pop-ups for this site and try again.' }) }}>Print invoice</button><button type="button" className="btn sm" ref={first} onClick={onClose}>Close</button></div>
        </div>

        <div className="invcard" style={{ marginTop: 14 }}>
          <div><span className="muted small">Invoice amount</span><b>{money(inv.amount)}</b></div>
          <div><span className="muted small">Received</span><b>{money(inv.paid)}</b></div>
          <div><span className="muted small">Discount</span><b><DiscountCell kind="invoice" item={inv} /></b></div>
          <div><span className="muted small">Still owed, due {shortDate(inv.due)}</span><b className={owed ? 'warnc' : 'ok'}>{owed ? money(inv.balance) : 'Paid in full'}</b></div>
          {inv.remarks && <div style={{ gridColumn: '1 / -1' }}><span className="muted small">Remarks</span>{inv.remarks}</div>}
        </div>

        <h3 style={{ margin: '16px 0 6px', fontSize: 14 }}>Payments received</h3>
        {payments.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Into</th><th>By</th><th>Note</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{payments.map(({ m, a }) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{nameOf(m.to)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td>{m.by}</td><td className="muted">{m.note}</td><td className="num">{money(a)}</td><td><EntryActions s={s} entry={m} /></td></tr>)}</tbody>
          </table></div>
        ) : <div className="muted">Nothing received yet.</div>}

        {owed && (() => {
          const msg = reminderText(s.settings?.shop_name || '', inv.customer, [inv], today)
          return (
            <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
              <span className="muted small" style={{ flex: 1 }}>Remind the customer about this invoice</span>
              <button type="button" className="btn sm" onClick={async () => res((await copyText(msg)) ? {} : { error: 'Could not copy.' }, 'Reminder copied.')}>Copy reminder</button>
              <a className="btn sm" href={'https://wa.me/?text=' + encodeURIComponent(msg)} target="_blank" rel="noreferrer">Open in WhatsApp</a>
            </div>
          )
        })()}
        {owed ? (
          <form className="stack" onSubmit={save} style={{ marginTop: 16 }}>
            <h3 style={{ margin: 0, fontSize: 14 }}>Receive a payment on this invoice</h3>
            <div className="fgrid">
              <Field label="Amount (AED)" id="ip-a"><input id="ip-a" inputMode="decimal" placeholder={`Up to ${money(inv.balance)}`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
              <Field label="Date" id="ip-d"><input id="ip-d" type="date" max={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
              <Field label="Received into" id="ip-m"><select id="ip-m" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="Cash">Shop till</option><option value="Bank">Bank</option></select></Field>
              {f.mode === 'Bank' && <Field label="Bank method" id="ip-x"><select id="ip-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
            </div>
            {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(inv.balance)} that is owed.</span></div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setF({ ...f, amount: String(inv.balance) })}>Fill the full balance</button>
              <button type="submit" className="btn primary" disabled={!(amt > 0) || tooMuch}>Save payment</button>
            </div>
          </form>
        ) : <div className="callout" style={{ marginTop: 16 }}><span>This invoice is settled. An owner can still correct it with "Edit this invoice", or cancel the sale below if it was entered by mistake.</span></div>}
        {s.user?.role === 'owner' && editing && <EditInvoice s={s} inv={inv} onDone={() => setEditing(false)} />}
        {s.user?.role === 'owner' && <div className="row" style={{ justifyContent: 'flex-end', gap: 18, marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {!editing && <button type="button" className="btn sm" onClick={() => setEditing(true)}>Edit this invoice</button>}
          <button type="button" className="linkbtn" onClick={() => setCancelling(true)}>Delete this sale</button>
        </div>}
        {cancelling && <ReasonDialog title={`Delete invoice ${inv.no}?`} confirmLabel="Delete the sale"
          text={`The sale of ${money(inv.amount)} to ${inv.customer} is removed from the books${payments.length ? ' and the payments received on it are reversed (the money goes back out of the till or bank)' : ''}. The invoice number cannot be used again.`}
          onConfirm={(reason) => actions.voidSale({ id: inv.id, reason })} onClose={() => { setCancelling(false) }} />}
      </div>
    </div>
  )
}

export function SalesTable({ rows, empty = 'No sales yet.', canEdit = false, onOpen, rowActions }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Type</th><th className="num">Amount</th><th className="num">Received</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th><th>Remarks</th>{rowActions && <th></th>}</tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td>{shortDate(i.date)}</td><td>{onOpen ? <button type="button" className="linkbtn invno" onClick={() => onOpen(i.id)} aria-label={`Open invoice ${i.no}`}>{i.no}</button> : i.no}</td><td><PartyName kind="customer" name={i.customer} /></td>
              <td>{i.type}{i.type === 'Credit' ? `, ${i.terms}d` : ''}</td>
              <td className="num">{money(i.amount)}</td><td className="num">{money(i.paid)}</td>
              <td className="num">{canEdit ? <DiscountCell kind="invoice" item={i} /> : i.discount ? money(i.discount) : ''}</td>
              <td className="num">{money(i.balance)}</td>
              <td><StatusPill status={i.status === 'Paid' ? 'Paid' : i.status} /></td><td className="muted">{i.remarks}</td>
              {rowActions && <td className="num">{rowActions(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ReceivePayment({ s }) {
  const res = useResult()
  const all = useMemo(() => invoicesView(s).map((i) => ({ ...i, party: i.customer })), [s])
  const names = useMemo(() => uniqueNames(all.filter((i) => !isUnnamed(i.customer)).map((i) => i.customer)), [all])
  const [m, setM] = useState({ mode: 'Bank', method: 'Transfer' })
  const onSave = async ({ date, party, lines, amount }) => {
    const r = await actions.receivePaymentManual({ date, customer: party, mode: m.mode, method: m.mode === 'Bank' ? m.method : null, lines })
    return res(r, `Payment of ${money(amount)} from ${party} recorded.`)
  }
  return (
    <Card title="Receive a payment" right="Pick the customer, see what he owes, and choose which invoices the money settles">
      <Settle s={s} kind="customer" items={all} names={names} onSave={onSave}>
        <Field label="Received into" id="rp-m"><select id="rp-m" value={m.mode} onChange={(e) => setM({ ...m, mode: e.target.value })}><option value="Bank">Bank</option><option value="Cash">Shop till</option></select></Field>
        {m.mode === 'Bank' && <Field label="Bank method" id="rp-x"><select id="rp-x" value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
      </Settle>
    </Card>
  )
}

export default function Sales({ s }) {
  const all = useMemo(() => invoicesView(s), [s])
  const [q, setQ] = useState('')
  const [st, setSt] = useState('All')
  const [openId, setOpenId] = useState(null)
  const match = (i) => !q || `${i.customer} ${i.no}`.toLowerCase().includes(q.trim().toLowerCase())
  const byQuery = all.filter(match)
  const FILTERS = [['All', () => true], ['Open', (i) => i.balance > 0.005], ['Overdue', (i) => i.status === 'Overdue'], ['Due soon', (i) => i.status === 'Due soon'], ['Paid', (i) => i.balance <= 0.005]]
  const counts = Object.fromEntries(FILTERS.map(([k, fn]) => [k, byQuery.filter(fn).length]))
  const rows = byQuery.filter(FILTERS.find(([k]) => k === st)[1])
  const t = searchTotals(rows)
  const emptyText = q || st !== 'All' ? `No ${st === 'All' ? '' : st.toLowerCase() + ' '}invoices${q ? ` match "${q}"` : ' right now'}.` : 'No sales yet.'
  return (
    <>
      <div className="topbar"><div><h1>Sales register</h1><div className="muted">Every sale, what was received, and what is still owed</div></div></div>
      <SaleForm s={s} />
      <ReceivePayment s={s} />
      <Card title="Search and follow up" right={<ExportButton name="sales" rows={rows} columns={[['Date', (i) => i.date], ['Invoice', (i) => i.no], ['Customer', (i) => i.customer], ['Type', (i) => i.type], ['Amount', (i) => i.amount], ['Received', (i) => i.paid], ['Discount', (i) => i.discount || 0], ['Balance', (i) => i.balance], ['Due', (i) => i.due], ['Status', (i) => i.status], ['Remarks', (i) => i.remarks]]} />}>
        <div className="find">
          <input type="search" placeholder="Search by customer name or invoice no." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sales" />
          <div className="chips" role="group" aria-label="Filter by status">
            {FILTERS.map(([k]) => <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => setSt(k)}>{k} <span className="n">{counts[k]}</span></button>)}
          </div>
        </div>
        <div className="tiles" style={{ marginTop: 14 }}>
          <Tile small label="Still to collect" value={money(t.pending)} sub={`${t.pendingCount} invoice(s)`} subClass={t.pending ? 'warnc' : ''} />
          <Tile small label="Overdue" value={money(t.overdue)} sub={t.overdue ? 'Follow up now' : 'Nothing overdue'} subClass={t.overdue ? 'bad' : 'ok'} />
          <Tile small label="Earliest due date" value={t.earliest ? shortDate(t.earliest) : 'None'} />
          <Tile small label="Received so far" value={money(t.paid)} sub={`Of ${money(t.amount)} invoiced`} />
        </div>
        <div className="muted small" style={{ margin: '12px 0 6px' }}>Showing {rows.length} of {all.length} invoices</div>
        <SalesTable rows={rows.slice(0, 80)} canEdit empty={emptyText} onOpen={setOpenId} />
      </Card>
      {openId != null && <InvoicePanel s={s} id={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}