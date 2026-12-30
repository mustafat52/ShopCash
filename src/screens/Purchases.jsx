import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, allocateOldestFirst, nextBillNo } from '../lib/data'
import { billsView, balance, searchTotals, nameOf } from '../lib/calc'
import { todayStr, money, shortDate, round2, addDays } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, Tile, useResult, Empty, ReasonDialog, EntryActions, ExportButton } from '../components'
import { DiscountCell } from './Sales'
import { Settle } from './Settle'
import { ChequeForm, ChequesCard, ChequeTag } from './Cheques'
import { exactName, similarNames, uniqueNames } from '../lib/names'
import { PartyName } from '../party'

function BillForm({ s }) {
  const res = useResult()
  const suppliers = uniqueNames(s.bills.map((b) => b.supplier))
  const blank = () => ({ date: todayStr(), no: nextBillNo(s), supplierInv: '', supplier: '', amount: '', terms: '30', pdc: '', discount: '', remarks: '' })
  const [f, setF] = useState(blank)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const matched = exactName(f.supplier, suppliers)
  const near = f.supplier.trim() && !matched ? similarNames(f.supplier, suppliers) : []
  const submit = async (e) => {
    e.preventDefault()
    if (res(await actions.addBill({ date: f.date, no: f.no, supplier: matched || f.supplier.trim(), amount: parseFloat(f.amount) || 0, terms: f.terms, pdcDate: f.pdc, supplierInv: f.supplierInv, remarks: f.remarks, discount: parseFloat(f.discount) || 0 }), `Bill ${f.no} saved.`)) setF({ ...blank(), no: String(parseInt(f.no, 10) + 1) })
  }
  return (
    <Card title="Enter a supplier bill" right="Entering a bill moves no money. Paying it does.">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Bill date" id="bf-d"><input id="bf-d" type="date" max={todayStr()} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Our bill no." id="bf-n"><input id="bf-n" value={f.no} onChange={(e) => set('no', e.target.value)} /></Field>
          <Field label="Supplier's invoice no." id="bf-i"><input id="bf-i" value={f.supplierInv} onChange={(e) => set('supplierInv', e.target.value)} /></Field>
          <Field label="Supplier" id="bf-s"><input id="bf-s" list="suppliers" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} /><datalist id="suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist></Field>
          <Field label="Amount (AED)" id="bf-a"><input id="bf-a" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          <Field label="Terms (days)" id="bf-t"><input id="bf-t" inputMode="numeric" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>
          <Field label="Cheque date (PDC)" id="bf-p"><input id="bf-p" type="date" value={f.pdc} onChange={(e) => set('pdc', e.target.value)} /></Field>
          <Field label="Discount received" id="bf-x"><input id="bf-x" inputMode="decimal" placeholder="0.00" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
          <Field label="Remarks" id="bf-r"><input id="bf-r" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
        </div>
        {near.length > 0 && <div className="callout info"><span>This supplier is new. Did you mean {near.map((n, i) => <span key={n}>{i ? ', ' : ''}<button type="button" className="linkbtn" onClick={() => set('supplier', n)}>{n}</button></span>)}? Pick it to avoid a second profile for the same supplier.</span></div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save bill</button></div>
      </form>
    </Card>
  )
}

/** Shows the balance of the chosen "paid from" place before and after, so nobody pays out of an account that cannot cover it. */
export function PaidFromNote({ who, have, amt, what }) {
  if (who !== 'ownerA' && who !== 'ownerB') return null
  const name = who === 'ownerA' ? 'Yusuf' : 'Hunaid'
  const after = round2(have - amt)
  return (
    <div className={`callout ${after < -0.005 ? 'bad' : 'info'}`}>
      <span>{name} is carrying <b>{money(have)}</b>.{amt > 0 ? <> After this {what} he will carry <b>{money(after)}</b>.</> : null} It is recorded in {name}'s cash history on the Cash with owners page.</span>
    </div>
  )
}

export function PayBills({ s, supplier = '', title }) {
  const res = useResult()
  const all = useMemo(() => billsView(s).map((b) => ({ ...b, party: b.supplier })), [s])
  const names = useMemo(() => uniqueNames(all.map((b) => b.supplier)), [all])
  const [m, setM] = useState({ from: 'till', method: 'Transfer' })
  const [picked, setPicked] = useState(supplier)          // the supplier, once one has been chosen
  const pdc = m.from === 'pdc'
  const have = pdc ? undefined : balance(s, m.from)
  const fromName = { bank: 'The bank', till: 'The shop till' }[m.from]
  const onSave = async ({ date, party, lines, amount }) => {
    const r = await actions.payBillsManual({ date, supplier: party, from: m.from, method: m.from === 'bank' ? m.method : null, lines })
    return res(r, `Payment of ${money(amount)} to ${party} recorded.`)
  }
  // "Paid from" only appears once the supplier is known.
  const paidFrom = (
    <div className="fgrid" style={{ marginBottom: 12 }}>
      <Field label="Paid from" id="pb-f">
        <select id="pb-f" value={m.from} onChange={(e) => setM({ ...m, from: e.target.value })}>
          <option value="till">Cash (shop till, available {money(balance(s, 'till'))})</option>
          <option value="pdc">PDC (post-dated cheque)</option>
          <option value="bank">Bank transfer (available {money(balance(s, 'bank'))})</option>
        </select>
      </Field>
      {m.from === 'bank' && <Field label="Bank method" id="pb-x"><select id="pb-x" value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
    </div>
  )
  const right = picked ? (pdc ? 'One cheque for whole bills' : 'Choose which bills this payment settles') : 'Pick the supplier, see every bill, and choose which ones this payment settles'
  return (
    <Card title={title || 'Pay a supplier'} right={right}>
      {pdc && picked ? (
        <>
          {!supplier && (
            <div className="invcard" style={{ marginBottom: 12 }}>
              <div><span className="muted small">Supplier</span><b><PartyName kind="supplier" name={picked} /></b></div>
              <button type="button" className="btn sm" onClick={() => setPicked('')}>Change supplier</button>
            </div>
          )}
          {paidFrom}
          <ChequeForm s={s} supplier={picked} names={names} />
        </>
      ) : (
        <Settle s={s} kind="supplier" items={all} names={names} onSave={onSave} lockParty={!!supplier} initialParty={picked} onParty={setPicked} beforeAmount={paidFrom} history={!supplier}
          profileHref={(n) => '#/supplier/' + encodeURIComponent(n)} onPickParty={supplier ? undefined : (n) => { location.hash = '#/supplier/' + encodeURIComponent(n) }} limit={have} limitLabel={fromName} />
      )}
    </Card>
  )
}

/** One bill in full: details, the payments made against it, and (while money is still owed) pay it or take a discount. */
function EditBill({ s, bill, onDone }) {
  const res = useResult()
  const suppliers = useMemo(() => uniqueNames(s.bills.map((b) => b.supplier)), [s.bills])
  const [f, setF] = useState({ supplier: bill.supplier, amount: String(bill.amount), discount: bill.discount ? String(bill.discount) : '', terms: String(bill.terms || 0), supplierInv: bill.supplierInv || '', remarks: bill.remarks || '', chequeNo: bill.chequeNo || '', pdcDate: bill.pdcDate || '', reason: '' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amount = parseFloat(f.amount) || 0, discount = parseFloat(f.discount) || 0
  const left = round2(amount - discount - bill.paid)
  const tooLow = left < -0.005
  const named = f.supplier.trim().length > 0
  const matched = named ? exactName(f.supplier, suppliers) : null
  const near = named ? similarNames(f.supplier, suppliers) : []
  const onPending = !!bill.cheque && !bill.cheque.clearedOn
  const moneyChanged = onPending && (amount !== bill.amount || discount !== (bill.discount || 0) || (matched || f.supplier.trim()).toLowerCase() !== bill.supplier.toLowerCase())
  const ok = named && amount > 0 && !tooLow && !moneyChanged && f.reason.trim()
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.editBill({ id: bill.id, supplier: matched || f.supplier.trim(), amount, discount, terms: f.terms, supplierInv: f.supplierInv, remarks: f.remarks, chequeNo: f.chequeNo, pdcDate: f.pdcDate, reason: f.reason })
    if (res(r, `Bill ${bill.no} updated.`)) onDone()
  }
  return (
    <form className="stack" onSubmit={save} style={{ marginTop: 16, padding: 14, border: '1px solid var(--line)', borderRadius: 10 }}>
      <h3 style={{ margin: 0, fontSize: 14 }}>Edit bill {bill.no}</h3>
      <div className="muted small">Already paid on this bill: {money(bill.paid)}. That money stays where it was recorded. The date and bill number cannot be changed; if either is wrong, cancel the bill and enter it again.</div>
      <div className="fgrid">
        <Field label="Supplier" id="eb-s"><input id="eb-s" list="eb-names" autoComplete="off" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} /><datalist id="eb-names">{suppliers.map((n) => <option key={n} value={n} />)}</datalist></Field>
        <Field label="Their invoice no." id="eb-i"><input id="eb-i" autoComplete="off" value={f.supplierInv} onChange={(e) => set('supplierInv', e.target.value)} /></Field>
        <Field label="Bill amount (AED)" id="eb-a"><input id="eb-a" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
        <Field label="Discount received (AED)" id="eb-d"><input id="eb-d" inputMode="decimal" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
        <Field label="Payment terms (days)" id="eb-t"><input id="eb-t" inputMode="numeric" value={f.terms} onChange={(e) => set('terms', e.target.value)} /></Field>
        <Field label="Cheque number (PDC)" id="eb-cn"><input id="eb-cn" autoComplete="off" disabled={!!bill.cheque} value={bill.cheque ? bill.cheque.no : f.chequeNo} onChange={(e) => set('chequeNo', e.target.value)} /></Field>
        <Field label="Cheque date (PDC)" id="eb-cd"><input id="eb-cd" type="date" disabled={!!bill.cheque} value={f.pdcDate} onChange={(e) => set('pdcDate', e.target.value)} /></Field>
      </div>
      {bill.cheque ? <div className="muted small">This bill is on cheque {bill.cheque.no}. To change that cheque's number, date or remarks, use Edit on the cheque (on the supplier's page or the Purchases page).</div> : <div className="muted small">A cheque date makes the bill fall due on that date. Clear both boxes to remove it.</div>}
      <Field label="Remarks" id="eb-r"><input id="eb-r" value={f.remarks} onChange={(e) => set('remarks', e.target.value)} /></Field>
      {named && !matched && near.length > 0 && <div className="callout"><span>Did you mean {near[0]}? <button type="button" className="linkbtn" onClick={() => set('supplier', near[0])}>Use {near[0]}</button></span></div>}
      {named && !matched && !near.length && <div className="callout"><span>{f.supplier.trim()} is not an existing supplier, so this will create a new one.</span></div>}
      {tooLow && <div className="callout bad"><span>{money(bill.paid)} has already been paid, so the amount after discount cannot be below that. If a payment was wrong, reverse it first.</span></div>}
      {moneyChanged && <div className="callout bad"><span>This bill is on cheque {bill.cheque.no}. Cancel that cheque first to change the amount, discount or supplier. Their invoice no., terms and remarks can still be changed.</span></div>}
      {!tooLow && !moneyChanged && amount > 0 && <div className="muted small">After this change the bill will owe {money(Math.max(left, 0))}.</div>}
      <Field label="Why is this being changed? (kept in the activity log)" id="eb-w"><input id="eb-w" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="For example: wrong amount typed" /></Field>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary" disabled={!ok}>Save changes</button>
      </div>
    </form>
  )
}

export function BillPanel({ s, id, onClose }) {
  const res = useResult()
  const bill = billsView(s).find((b) => b.id === id)
  const [f, setF] = useState({ amount: '', date: todayStr(), from: 'till', method: 'Transfer' })
  const [cancelling, setCancelling] = useState(false)
  const [editing, setEditing] = useState(false)
  const first = useRef(null)
  useEffect(() => {
    first.current?.focus()
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  if (!bill) return null
  const payments = s.movements
    .map((m) => ({ m, a: (m.alloc || []).filter((x) => x.type === 'bill' && x.id === bill.id).reduce((t, x) => t + x.amount, 0) }))
    .filter((x) => x.a > 0)
    .sort((x, y) => (x.m.date < y.m.date ? -1 : x.m.date > y.m.date ? 1 : x.m.id - y.m.id))
  const owed = bill.balance > 0.005
  const amt = parseFloat(f.amount) || 0
  const tooMuch = amt > bill.balance + 0.005
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.payBillsManual({ date: f.date, supplier: bill.supplier, from: f.from, method: f.from === 'bank' ? f.method : null, lines: [{ id: bill.id, amount: amt }] })
    if (res(r, `Payment of ${money(amt)} recorded against bill ${bill.no}.`)) setF({ ...f, amount: '' })
  }
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="bp-title">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div><h2 id="bp-title" style={{ margin: 0 }}>Bill {bill.no}, <PartyName kind="supplier" name={bill.supplier} /></h2><div className="muted small">{shortDate(bill.date)}{bill.supplierInv ? ` · their invoice ${bill.supplierInv}` : ''}{bill.cheque ? ` · cheque ${bill.cheque.no} dated ${shortDate(bill.cheque.date)}${bill.cheque.clearedOn ? ', cleared' : ''}` : bill.pdcDate ? ` · cheque dated ${shortDate(bill.pdcDate)}` : ''}</div></div>
          <div className="row"><StatusPill status={bill.status} /><button type="button" className="btn sm" ref={first} onClick={onClose}>Close</button></div>
        </div>

        <div className="invcard" style={{ marginTop: 14 }}>
          <div><span className="muted small">Bill amount</span><b>{money(bill.amount)}</b></div>
          <div><span className="muted small">Paid</span><b>{money(bill.paid)}</b></div>
          <div><span className="muted small">Discount received</span><b><DiscountCell kind="bill" item={bill} /></b></div>
          <div><span className="muted small">Still owed, due {shortDate(bill.due)}</span><b className={owed ? 'warnc' : 'ok'}>{owed ? money(bill.balance) : 'Paid in full'}</b></div>
          {bill.remarks && <div style={{ gridColumn: '1 / -1' }}><span className="muted small">Remarks</span>{bill.remarks}</div>}
        </div>

        <h3 style={{ margin: '16px 0 6px', fontSize: 14 }}>Payments made</h3>
        {payments.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>From</th><th>By</th><th>Note</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{payments.map(({ m, a }) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{nameOf(m.from)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td>{m.by}</td><td className="muted">{m.note}</td><td className="num">{money(a)}</td><td><EntryActions s={s} entry={m} /></td></tr>)}</tbody>
          </table></div>
        ) : <div className="muted">Nothing paid yet.</div>}

        {owed ? (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Pay this bill</h3>
            <div className="fgrid" style={{ marginBottom: 10 }}>
              <Field label="Paid from" id="bp-f"><select id="bp-f" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}><option value="till">Cash (shop till, available {money(balance(s, 'till'))})</option><option value="pdc">PDC (post-dated cheque)</option><option value="bank">Bank transfer (available {money(balance(s, 'bank'))})</option></select></Field>
              {f.from === 'bank' && <Field label="Bank method" id="bp-x"><select id="bp-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
            </div>
            {f.from === 'pdc'
              ? (bill.cheque && !bill.cheque.clearedOn
                  ? <div className="callout"><span>This bill is already on cheque {bill.cheque.no} dated {shortDate(bill.cheque.date)}. Mark that cheque as cleared from the supplier's page when it is cashed.</span></div>
                  : <ChequeForm s={s} supplier={bill.supplier} fixedIds={[bill.id]} />)
              : (
          <form className="stack" onSubmit={save}>
            <div className="fgrid">
              <Field label="Amount (AED)" id="bp-a"><input id="bp-a" inputMode="decimal" placeholder={`Up to ${money(bill.balance)}`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
              <Field label="Date" id="bp-d"><input id="bp-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            </div>
            {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(bill.balance)} that is owed.</span></div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setF({ ...f, amount: String(bill.balance) })}>Fill the full balance</button>
              <button type="submit" className="btn primary" disabled={!(amt > 0) || tooMuch}>Save payment</button>
            </div>
          </form>)}
          </div>
        ) : <div className="callout" style={{ marginTop: 16 }}><span>This bill is settled. An owner can still correct it with "Edit this bill", or cancel it below if it was entered by mistake.</span></div>}
        {s.user?.role === 'owner' && editing && <EditBill s={s} bill={bill} onDone={() => setEditing(false)} />}
        {s.user?.role === 'owner' && <div className="row" style={{ justifyContent: 'flex-end', gap: 18, marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {!editing && <button type="button" className="btn sm" onClick={() => setEditing(true)}>Edit this bill</button>}
          <button type="button" className="linkbtn" onClick={() => setCancelling(true)}>Delete this bill</button>
        </div>}
        {cancelling && <ReasonDialog title={`Delete bill ${bill.no}?`} confirmLabel="Delete the bill"
          text={`The bill of ${money(bill.amount)} from ${bill.supplier} is removed from the books${payments.length ? ' and the payments made on it are reversed (the money goes back into the till or bank)' : ''}. The bill number cannot be used again.`}
          onConfirm={(reason) => actions.voidBill({ id: bill.id, reason })} onClose={() => setCancelling(false)} />}
      </div>
    </div>
  )
}

export function BillsTable({ rows, onOpen, empty = 'No bills.' }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Date</th><th>Bill</th><th>Supplier</th><th>Their inv.</th><th>Due</th><th className="num">Amount</th><th className="num">Paid</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th><th>Remarks</th></tr></thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id}>
              <td>{shortDate(b.date)}</td><td>{onOpen ? <button type="button" className="linkbtn invno" onClick={() => onOpen(b.id)} aria-label={`Open bill ${b.no}`}>{b.no}</button> : b.no}</td><td><PartyName kind="supplier" name={b.supplier} />{b.pdcDate ? <div className="muted small">Cheque dated {shortDate(b.pdcDate)}</div> : null}</td>
              <td>{b.supplierInv}</td><td>{shortDate(b.due)}<ChequeTag b={b} /></td><td className="num">{money(b.amount)}</td><td className="num">{money(b.paid)}</td>
              <td className="num">{b.discount ? money(b.discount) : ''}</td>
              <td className="num">{money(b.balance)}</td><td><StatusPill status={b.status} /></td><td className="muted">{b.remarks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SuppliersOverview({ s }) {
  const rows = useMemo(() => {
    const by = new Map()
    for (const b of billsView(s)) {
      const k = (exactName(b.supplier, [...by.values()].map((x) => x.name)) || b.supplier)
      const r = by.get(k.toLowerCase().trim()) || { name: k, open: 0, due: 0, over: 0, next: null }
      if (b.balance > 0.005) {
        r.open += 1; r.due = round2(r.due + b.balance)
        if (b.status === 'Overdue') r.over = round2(r.over + b.balance)
        if (!r.next || b.due < r.next) r.next = b.due
      }
      by.set(k.toLowerCase().trim(), r)
    }
    return [...by.values()].sort((a, b) => b.due - a.due || a.name.localeCompare(b.name))
  }, [s])
  if (!rows.length) return null
  return (
    <Card title="Suppliers" right="Click a name to see all his bills, history and next payment">
      <div className="tw"><table className="stack-tbl">
        <thead><tr><th>Supplier</th><th className="num">Open bills</th><th className="num">Total due</th><th className="num">Overdue</th><th>Next due</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.name}>
            <td data-label="Supplier"><a className="linkbtn invno" href={'#/supplier/' + encodeURIComponent(r.name)}>{r.name}</a></td>
            <td className="num" data-label="Open bills">{r.open}</td>
            <td className="num" data-label="Total due">{money(r.due)}</td>
            <td className={`num ${r.over ? 'bad' : ''}`} data-label="Overdue">{r.over ? money(r.over) : ''}</td>
            <td data-label="Next due">{r.next ? shortDate(r.next) : <span className="muted">Nothing due</span>}</td>
          </tr>))}</tbody>
      </table></div>
    </Card>
  )
}

export default function Purchases({ s }) {
  const all = useMemo(() => billsView(s), [s])
  const [q, setQ] = useState('')
  const [st, setSt] = useState('All')
  const [openId, setOpenId] = useState(null)
  const byQuery = all.filter((b) => !q || `${b.supplier} ${b.no} ${b.supplierInv}`.toLowerCase().includes(q.trim().toLowerCase()))
  const FILTERS = [['All', () => true], ['Open', (b) => b.balance > 0.005], ['Overdue', (b) => b.status === 'Overdue'], ['Due soon', (b) => b.status === 'Due soon'], ['Paid', (b) => b.balance <= 0.005]]
  const counts = Object.fromEntries(FILTERS.map(([k, fn]) => [k, byQuery.filter(fn).length]))
  const rows = byQuery.filter(FILTERS.find(([k]) => k === st)[1])
  const t = searchTotals(rows)
  const emptyText = q || st !== 'All' ? `No ${st === 'All' ? '' : st.toLowerCase() + ' '}bills${q ? ` match "${q}"` : ' right now'}.` : 'No bills yet.'
  return (
    <>
      <div className="topbar"><div><h1>Purchases and bills</h1><div className="muted">What we owe suppliers, and every payment against it</div></div></div>
      <BillForm s={s} />
      <PayBills s={s} />
      <ChequesCard s={s} />
      <SuppliersOverview s={s} />
      <Card title="Search and follow up" right={<ExportButton name="bills" rows={rows} columns={[['Date', (b) => b.date], ['Bill', (b) => b.no], ['Supplier', (b) => b.supplier], ['Supplier invoice', (b) => b.supplierInv], ['Due', (b) => b.due], ['Amount', (b) => b.amount], ['Paid', (b) => b.paid], ['Discount', (b) => b.discount || 0], ['Balance', (b) => b.balance], ['Status', (b) => b.status], ['Remarks', (b) => b.remarks]]} />}>
        <div className="find">
          <input type="search" placeholder="Search by supplier name, bill no. or their invoice no." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bills" />
          <div className="chips" role="group" aria-label="Filter by status">
            {FILTERS.map(([k]) => <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => setSt(k)}>{k} <span className="n">{counts[k]}</span></button>)}
          </div>
        </div>
        <div className="tiles" style={{ marginTop: 14 }}>
          <Tile small label="Still to pay" value={money(t.pending)} sub={`${t.pendingCount} bill(s)`} subClass={t.pending ? 'warnc' : ''} />
          <Tile small label="Overdue" value={money(t.overdue)} sub={t.overdue ? 'Pay or agree a new date' : 'Nothing overdue'} subClass={t.overdue ? 'bad' : 'ok'} />
          <Tile small label="Earliest due date" value={t.earliest ? shortDate(t.earliest) : 'None'} />
          <Tile small label="Paid so far" value={money(t.paid)} sub={`Of ${money(t.amount)} billed`} />
        </div>
        <div className="muted small" style={{ margin: '12px 0 6px' }}>Showing {rows.length} of {all.length} bills</div>
        <BillsTable rows={rows.slice(0, 80)} onOpen={setOpenId} empty={emptyText} />
      </Card>
      {openId != null && <BillPanel s={s} id={openId} onClose={() => setOpenId(null)} />}
    </>
  )
}