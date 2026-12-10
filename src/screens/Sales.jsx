import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, allocateOldestFirst, nextInvoiceNo } from '../lib/data'
import { invoicesView, searchTotals } from '../lib/calc'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, KV, useResult, Empty } from '../components'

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

export function DiscountCell({ kind, item }) {
  const res = useResult()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState('')
  if (!edit) return <span>{item.discount ? money(item.discount) : ''} <button className="linkbtn" onClick={() => { setV(item.discount || ''); setEdit(true) }}>{item.discount ? 'Change' : 'Add'}</button></span>
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <input style={{ width: 90 }} inputMode="decimal" aria-label="Discount amount" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn sm" onClick={async () => { if (res(await actions.setDiscount({ kind, id: item.id, amount: parseFloat(v) || 0 }), 'Discount saved.')) setEdit(false) }}>Save</button>
    </span>
  )
}

export function SalesTable({ rows, empty = 'No sales yet.', canEdit = false }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Type</th><th className="num">Amount</th><th className="num">Received</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th><th>Remarks</th></tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td>{shortDate(i.date)}</td><td>{i.no}</td><td>{i.customer}</td>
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
  const open = useMemo(() => invoicesView(s).filter((i) => i.balance > 0.005), [s])
  const customers = [...new Set(open.map((i) => i.customer))]
  const [f, setF] = useState({ customer: '', amount: '', mode: 'Bank', method: 'Transfer', date: todayStr(), how: 'auto' })
  const [lines, setLines] = useState({})
  const items = open.filter((i) => i.customer === f.customer).sort((a, b) => (a.due < b.due ? -1 : 1))
  const owes = round2(items.reduce((a, i) => a + i.balance, 0))
  const manualTotal = round2(Object.values(lines).reduce((a, v) => a + (parseFloat(v) || 0), 0))
  const amt = f.how === 'auto' ? parseFloat(f.amount) || 0 : manualTotal
  const preview = allocateOldestFirst(items, amt)
  const submit = async (e) => {
    e.preventDefault()
    const method = f.mode === 'Bank' ? f.method : null
    const r = f.how === 'auto'
      ? await actions.receivePayment({ date: f.date, customer: f.customer, amount: amt, mode: f.mode, method })
      : await actions.receivePaymentManual({ date: f.date, customer: f.customer, mode: f.mode, method, lines: items.map((i) => ({ id: i.id, amount: parseFloat(lines[i.id]) || 0 })).filter((x) => x.amount > 0) })
    if (res(r, `Payment of ${money(amt)} recorded.`)) { setF({ ...f, amount: '' }); setLines({}) }
  }
  return (
    <Card title="Receive a payment" right="One payment can settle several invoices">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Customer" id="rp-c">
            <select id="rp-c" value={f.customer} onChange={(e) => { setF({ ...f, customer: e.target.value }); setLines({}) }}>
              <option value="">Choose a customer</option>{customers.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Date" id="rp-d"><input id="rp-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Received into" id="rp-m"><select id="rp-m" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="Bank">Bank</option><option value="Cash">Shop till</option></select></Field>
          {f.mode === 'Bank' && <Field label="Bank method" id="rp-x"><select id="rp-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
        </div>
        <div className="row"><span className="muted small">Apply it:</span><Tabs value={f.how} onChange={(how) => setF({ ...f, how })} options={[['auto', 'Oldest first'], ['choose', 'I choose the invoices']]} /></div>
        {f.how === 'auto' ? (
          <div className="fgrid"><Field label="Amount (AED)" id="rp-a"><input id="rp-a" inputMode="decimal" placeholder={f.customer ? `Owes ${money(owes)}` : '0.00'} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field></div>
        ) : f.customer ? (
          <div className="tw"><table>
            <thead><tr><th>Invoice</th><th>Due</th><th className="num">Balance</th><th className="num">Receive now</th><th className="num">Balance after</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id}><td>{i.no}</td><td>{shortDate(i.due)}</td><td className="num">{money(i.balance)}</td>
                <td className="num"><input style={{ width: 110, textAlign: 'right' }} inputMode="decimal" aria-label={`Receive for invoice ${i.no}`} value={lines[i.id] ?? ''} onChange={(e) => setLines({ ...lines, [i.id]: e.target.value })} /></td>
                <td className="num">{money(round2(i.balance - (parseFloat(lines[i.id]) || 0)))}</td></tr>
            ))}<tr className="total"><td colSpan={3}>Total received</td><td className="num">{money(manualTotal)}</td><td /></tr></tbody>
          </table></div>
        ) : <div className="muted">Choose a customer to see their open invoices.</div>}
        {f.how === 'auto' && f.customer && amt > 0 && (
          <div className="callout bank"><span>{preview.parts.map((p) => `Invoice ${p.no}: ${money(p.amount)}`).join('   |   ')}{preview.leftover > 0.005 ? `   |   ${money(preview.leftover)} is more than they owe` : ''}</span></div>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!f.customer || !(amt > 0)}>Save payment</button></div>
      </form>
    </Card>
  )
}

export default function Sales({ s }) {
  const all = useMemo(() => invoicesView(s), [s])
  const [q, setQ] = useState('')
  const [st, setSt] = useState('All')
  const rows = all.filter((i) => (st === 'All' || (st === 'Open' ? i.balance > 0.005 : i.status === st)) && (!q || `${i.customer} ${i.no}`.toLowerCase().includes(q.toLowerCase())))
  const t = searchTotals(rows)
  return (
    <>
      <div className="topbar"><div><h1>Sales register</h1><div className="muted">Every sale, what was received, and what is still owed</div></div></div>
      <SaleForm s={s} />
      <ReceivePayment s={s} />
      <Card title="Search and follow up" right={`${rows.length} shown`}>
        <div className="row" style={{ marginBottom: 12 }}>
          <input style={{ maxWidth: 280 }} placeholder="Customer name or invoice no." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sales" />
          <div className="seg" role="group" aria-label="Filter">
            {['All', 'Open', 'Overdue', 'Due soon', 'Paid'].map((x) => <button key={x} className={st === x ? 'on' : ''} onClick={() => setSt(x)}>{x}</button>)}
          </div>
        </div>
        <div className="cols2" style={{ marginBottom: 14 }}>
          <KV rows={[['Matching invoices found', t.count], ['Total invoice amount', money(t.amount)], ['Total already received', money(t.paid)], ['Total still pending', money(t.pending), t.pending ? 'warnc' : '']]} />
          <KV rows={[['Pending invoices', t.pendingCount], ['Overdue amount', money(t.overdue), t.overdue ? 'bad' : ''], ['Earliest pending due date', t.earliest ? shortDate(t.earliest) : 'None']]} />
        </div>
        <SalesTable rows={rows.slice(0, 80)} canEdit />
      </Card>
    </>
  )
}