import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, allocateOldestFirst, nextInvoiceNo } from '../lib/data'
import { invoicesView, searchTotals, nameOf } from '../lib/calc'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, KV, Tile, useResult, Empty, ReasonDialog, ReverseLink, ExportButton } from '../components'
import { printPage, html, copyText, reminderText } from '../lib/export'

/** One form, one entry: records the sale and the money received. Used by owners and the accountant. */
export function SaleForm({ s, fixedDate = false, onSaved }) {
  const res = useResult()
  const today = todayStr()
  const customers = useMemo(() => s.acctView?.customers || [...new Set(s.invoices.map((i) => i.customer))], [s.invoices, s.acctView])
  const blank = () => ({ date: today, no: nextInvoiceNo(s), customer: 'Walk-in', type: 'Cash', amount: '', terms: '', received: '', mode: 'Cash', method: 'Transfer', discount: '', remarks: '' })
  const [f, setF] = useState(blank)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amount = parseFloat(f.amount) || 0
  const discount = parseFloat(f.discount) || 0
  // "Received now" fills itself with amount minus discount until someone types in it.
  const due = Math.max(round2(amount - discount), 0)
  const auto = f.received === ''
  const received = auto ? (f.type === 'Credit' ? 0 : due) : parseFloat(f.received) || 0
  const shownReceived = auto ? (f.type === 'Credit' || !amount ? '' : String(due)) : f.received
  const [ask, setAsk] = useState(null) // credit dialog: { customer, terms }
  const chooseType = (type) => setF((p) => ({ ...p, type, mode: type === 'POS' ? 'Bank' : 'Cash', terms: type === 'Credit' ? p.terms || '30' : '', customer: type === 'Credit' && p.customer === 'Walk-in' ? '' : type !== 'Credit' ? 'Walk-in' : p.customer }))

  const save = async (over = {}) => {
    const v = { type: f.type, customer: f.customer, terms: f.terms, ...over }
    const no = f.no.trim() || nextInvoiceNo(s)
    const rec = v.type === 'Credit' && auto ? 0 : received
    const r = await actions.addSale({ date: f.date, no, customer: v.customer, type: v.type, amount, terms: v.terms, received: rec, mode: f.mode, remarks: f.remarks, discount, method: v.type === 'POS' ? 'POS' : f.mode === 'Bank' ? f.method : null })
    if (res(r, `Sale ${no} saved. ${rec > 0 ? `${money(rec)} went into the ${f.mode === 'Bank' ? 'bank' : 'till'}.` : 'Nothing received yet.'}${v.type === 'Credit' && rec < due ? ` ${money(round2(due - rec))} is owed by ${v.customer}.` : ''}`)) {
      setF({ ...blank(), no: String(parseInt(no, 10) + 1), date: f.date })
      setAsk(null)
      onSaved?.()
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (f.type !== 'Credit') {
      if (received > due + 0.005) { res({ error: `Received ${money(received)} is more than the amount after discount (${money(due)}).` }); return }
      if (received < due - 0.005) { setAsk({ customer: f.customer === 'Walk-in' ? '' : f.customer, terms: f.terms || '30' }); return }
    }
    await save()
  }

  return (
    <Card title="Record a sale">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Date" id="sf-date"><input id="sf-date" type="date" value={f.date} max={today} disabled={fixedDate} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Invoice no." id="sf-no"><input id="sf-no" value={f.no} onChange={(e) => set('no', e.target.value)} /></Field>
          <Field label="Sale type" id="sf-type">
            <select id="sf-type" value={f.type} onChange={(e) => chooseType(e.target.value)}>
              <option>Cash</option><option>POS</option><option>Credit</option>
            </select>
          </Field>
          <Field label="Customer" id="sf-cust">
            <input id="sf-cust" list="customers" value={f.customer} onChange={(e) => set('customer', e.target.value)} />
            <datalist id="customers">{customers.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Amount (AED)" id="sf-amt"><input id="sf-amt" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          {f.type === 'Credit' && <Field label="Credit terms (days)" id="sf-terms"><input id="sf-terms" inputMode="numeric" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>}
          <Field label="Discount given" id="sf-disc"><input id="sf-disc" inputMode="decimal" placeholder="0.00" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
          <Field label="Received now" id="sf-rec"><input id="sf-rec" inputMode="decimal" placeholder={f.type === 'Credit' ? '0.00' : 'Fills in by itself'} value={shownReceived} onChange={(e) => set('received', e.target.value)} /></Field>
          <Field label="Paid by" id="sf-mode">
            <select id="sf-mode" value={f.mode} onChange={(e) => set('mode', e.target.value)}><option>Cash</option><option>Bank</option></select>
          </Field>
          {f.mode === 'Bank' && f.type !== 'POS' && <Field label="Bank method" id="sf-method"><select id="sf-method" value={f.method} onChange={(e) => set('method', e.target.value)}><option>Transfer</option><option>Cheque</option></select></Field>}
          <Field label="Remarks" id="sf-rem"><input id="sf-rem" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
        </div>
        <div className="row between">
          <div className="muted small" style={{ maxWidth: '62ch' }}>
            One entry records the sale and the money received. Cash goes into the till, bank transfers, cheques and card settlements go to the bank. Nothing is entered a second time.
          </div>
          <button className="btn primary" type="submit">Save sale</button>
        </div>
      </form>
      {ask && <CreditDialog ask={ask} setAsk={setAsk} due={due} received={received} onConfirm={() => save({ type: 'Credit', customer: ask.customer.trim(), terms: ask.terms })} />}
    </Card>
  )
}

function CreditDialog({ ask, setAsk, due, received, onConfirm }) {
  const first = useRef(null)
  useEffect(() => {
    first.current?.focus()
    const k = (e) => { if (e.key === 'Escape') setAsk(null) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const left = round2(due - received)
  const ok = ask.customer.trim() && ask.customer.trim().toLowerCase() !== 'walk-in' && parseInt(ask.terms, 10) >= 0
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setAsk(null) }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cd-title">
        <h2 id="cd-title">This sale has to go in as Credit</h2>
        <p>The customer pays <b>{money(received)}</b> of <b>{money(due)}</b>, so <b>{money(left)}</b> is still owed. A part payment is recorded as a Credit sale, so the balance is carried forward and shows up when it is due.</p>
        <div className="fgrid">
          <Field label="Customer name (who owes it)" id="cd-c"><input id="cd-c" ref={first} value={ask.customer} onChange={(e) => setAsk({ ...ask, customer: e.target.value })} /></Field>
          <Field label="Credit terms (days)" id="cd-t"><input id="cd-t" inputMode="numeric" value={ask.terms} onChange={(e) => setAsk({ ...ask, terms: e.target.value })} /></Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn" onClick={() => setAsk(null)}>Go back and change the amount</button>
          <button type="button" className="btn primary" disabled={!ok} onClick={onConfirm}>Record as Credit</button>
        </div>
      </div>
    </div>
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
export function InvoicePanel({ s, id, onClose }) {
  const res = useResult()
  const inv = invoicesView(s).find((i) => i.id === id)
  const today = todayStr()
  const [f, setF] = useState({ amount: '', date: today, mode: 'Cash', method: 'Transfer' })
  const first = useRef(null)
  const [cancelling, setCancelling] = useState(false)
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
          <div><h2 id="ip-title" style={{ margin: 0 }}>Invoice {inv.no}, {inv.customer}</h2><div className="muted small">{shortDate(inv.date)} · {inv.type}{inv.type === 'Credit' ? `, ${inv.terms} days` : ''}</div></div>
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
            <tbody>{payments.map(({ m, a }) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{nameOf(m.to)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td>{m.by}</td><td className="muted">{m.note}</td><td className="num">{money(a)}</td><td><ReverseLink s={s} entry={m} label="Reverse" /></td></tr>)}</tbody>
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
        ) : <div className="callout" style={{ marginTop: 16 }}><span>This invoice is settled, so it is locked. Amounts and discounts on a paid invoice cannot be changed. If it was entered by mistake, cancel the sale below.</span></div>}
        {s.user?.role === 'owner' && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <button type="button" className="linkbtn" onClick={() => setCancelling(true)}>Cancel this sale (entered by mistake)</button>
        </div>}
        {cancelling && <ReasonDialog title={`Cancel invoice ${inv.no}?`} confirmLabel="Cancel the sale"
          text={`The sale of ${money(inv.amount)} to ${inv.customer} is removed from the books${payments.length ? ' and the payments received on it are reversed (the money goes back out of the till or bank)' : ''}. The invoice number cannot be used again.`}
          onConfirm={(reason) => actions.voidSale({ id: inv.id, reason })} onClose={() => { setCancelling(false) }} />}
      </div>
    </div>
  )
}

export function SalesTable({ rows, empty = 'No sales yet.', canEdit = false, onOpen }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Type</th><th className="num">Amount</th><th className="num">Received</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th><th>Remarks</th></tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td>{shortDate(i.date)}</td><td>{onOpen ? <button type="button" className="linkbtn invno" onClick={() => onOpen(i.id)} aria-label={`Open invoice ${i.no}`}>{i.no}</button> : i.no}</td><td>{i.customer}</td>
              <td>{i.type}{i.type === 'Credit' ? `, ${i.terms}d` : ''}</td>
              <td className="num">{money(i.amount)}</td><td className="num">{money(i.paid)}</td>
              <td className="num">{canEdit ? <DiscountCell kind="invoice" item={i} /> : i.discount ? money(i.discount) : ''}</td>
              <td className="num">{money(i.balance)}</td>
              <td><StatusPill status={i.status === 'Paid' ? 'Paid' : i.status} /></td><td className="muted">{i.remarks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ReceivePayment({ s }) {
  const res = useResult()
  const open = useMemo(() => invoicesView(s).filter((i) => i.balance > 0.005).sort((a, b) => (a.due < b.due ? -1 : 1)), [s])
  const [f, setF] = useState({ no: '', amount: '', mode: 'Bank', method: 'Transfer', date: todayStr(), how: 'one' })
  const [lines, setLines] = useState({})
  const inv = open.find((i) => i.no === f.no.trim()) || null          // the invoice that was typed or picked
  const typedNoMatch = f.no.trim() && !inv
  const items = inv ? open.filter((i) => i.customer === inv.customer) : []
  const owes = round2(items.reduce((a, i) => a + i.balance, 0))
  const manualTotal = round2(Object.values(lines).reduce((a, v) => a + (parseFloat(v) || 0), 0))
  const amt = f.how === 'choose' ? manualTotal : parseFloat(f.amount) || 0
  const limit = f.how === 'one' ? inv?.balance ?? 0 : owes
  const tooMuch = inv && amt > limit + 0.005
  const preview = f.how === 'auto' ? allocateOldestFirst([...items].sort((a, b) => (a.due < b.due ? -1 : 1)), amt) : null
  const pick = (no) => { setF({ ...f, no, amount: '' }); setLines({}) }
  const submit = async (e) => {
    e.preventDefault()
    if (!inv) return
    const method = f.mode === 'Bank' ? f.method : null
    let r
    if (f.how === 'one') r = await actions.receivePaymentManual({ date: f.date, customer: inv.customer, mode: f.mode, method, lines: [{ id: inv.id, amount: amt }] })
    else if (f.how === 'auto') r = await actions.receivePayment({ date: f.date, customer: inv.customer, amount: amt, mode: f.mode, method })
    else r = await actions.receivePaymentManual({ date: f.date, customer: inv.customer, mode: f.mode, method, lines: items.map((i) => ({ id: i.id, amount: parseFloat(lines[i.id]) || 0 })).filter((x) => x.amount > 0) })
    if (res(r, `Payment of ${money(amt)} recorded${f.how === 'one' ? ` against invoice ${inv.no}` : ''}.`)) { setF({ ...f, amount: '', no: f.how === 'one' ? '' : f.no }); setLines({}) }
  }
  return (
    <Card title="Receive a payment" right="Pick the invoice the customer is paying">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Invoice no." id="rp-n">
            <input id="rp-n" list="open-invoices" autoComplete="off" placeholder={open.length ? 'Type or pick an invoice no.' : 'No open invoices'} value={f.no} onChange={(e) => pick(e.target.value)} />
            <datalist id="open-invoices">{open.map((i) => <option key={i.id} value={i.no}>{`${i.customer}, owes ${money(i.balance)}, due ${shortDate(i.due)}`}</option>)}</datalist>
          </Field>
          <Field label="Date" id="rp-d"><input id="rp-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Received into" id="rp-m"><select id="rp-m" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="Bank">Bank</option><option value="Cash">Shop till</option></select></Field>
          {f.mode === 'Bank' && <Field label="Bank method" id="rp-x"><select id="rp-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
        </div>

        {typedNoMatch && <div className="callout warn"><span>No open invoice has the number <b>{f.no.trim()}</b>. It may be paid already, or the number is different.</span></div>}
        {inv && (
          <div className="invcard">
            <div><span className="muted small">Customer</span><b>{inv.customer}</b></div>
            <div><span className="muted small">Invoice {inv.no}, {shortDate(inv.date)}</span><b>{money(inv.amount)}</b></div>
            <div><span className="muted small">Already received{inv.discount ? ' + discount' : ''}</span><b>{money(round2(inv.paid + (inv.discount || 0)))}</b></div>
            <div><span className="muted small">Still owed, due {shortDate(inv.due)}</span><b className="warnc">{money(inv.balance)}</b></div>
            {items.length > 1 && <div className="muted small" style={{ gridColumn: '1 / -1' }}>{inv.customer} owes {money(owes)} in total across {items.length} open invoices.</div>}
          </div>
        )}

        {inv && <div className="row"><span className="muted small">Apply it to:</span><Tabs value={f.how} onChange={(how) => { setF({ ...f, how, amount: '' }); setLines({}) }} options={[['one', `Invoice ${inv.no} only`], ...(items.length > 1 ? [['auto', 'Oldest first, all their invoices'], ['choose', 'I choose the invoices']] : [])]} /></div>}

        {inv && f.how !== 'choose' && (
          <div className="fgrid"><Field label="Amount received (AED)" id="rp-a"><input id="rp-a" inputMode="decimal" placeholder={`Up to ${money(limit)}`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <div className="field"><label>&nbsp;</label><button type="button" className="btn" onClick={() => setF({ ...f, amount: String(limit) })}>Fill the full balance</button></div></div>
        )}
        {inv && f.how === 'choose' && (
          <div className="tw"><table>
            <thead><tr><th>Invoice</th><th>Due</th><th className="num">Balance</th><th className="num">Receive now</th><th className="num">Balance after</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id}><td>{i.no}</td><td>{shortDate(i.due)}</td><td className="num">{money(i.balance)}</td>
                <td className="num"><input style={{ width: 110, textAlign: 'right' }} inputMode="decimal" aria-label={`Receive for invoice ${i.no}`} value={lines[i.id] ?? ''} onChange={(e) => setLines({ ...lines, [i.id]: e.target.value })} /></td>
                <td className="num">{money(round2(i.balance - (parseFloat(lines[i.id]) || 0)))}</td></tr>
            ))}<tr className="total"><td colSpan={3}>Total received</td><td className="num">{money(manualTotal)}</td><td /></tr></tbody>
          </table></div>
        )}
        {f.how === 'auto' && inv && amt > 0 && preview && (
          <div className="callout bank"><span>{preview.parts.map((p) => `Invoice ${p.no}: ${money(p.amount)}`).join('   |   ')}{preview.leftover > 0.005 ? `   |   ${money(preview.leftover)} is more than they owe` : ''}</span></div>
        )}
        {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(limit)} that is owed{f.how === 'one' ? ` on invoice ${inv.no}` : ''}.</span></div>}
        {inv && amt > 0 && !tooMuch && f.how === 'one' && <div className="muted small">After this, invoice {inv.no} will owe {money(round2(inv.balance - amt))}{round2(inv.balance - amt) <= 0.005 ? ' and will be marked Paid' : ''}.</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!inv || !(amt > 0) || tooMuch}>Save payment</button></div>
      </form>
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