import { useEffect, useMemo, useRef, useState } from 'react'
import { actions, allocateOldestFirst, nextBillNo } from '../lib/data'
import { billsView, balance, searchTotals, nameOf } from '../lib/calc'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, Tile, useResult, Empty, ReasonDialog, ReverseLink, ExportButton } from '../components'
import { DiscountCell } from './Sales'

function BillForm({ s }) {
  const res = useResult()
  const suppliers = [...new Set(s.bills.map((b) => b.supplier))]
  const blank = () => ({ date: todayStr(), no: nextBillNo(s), supplierInv: '', supplier: '', amount: '', terms: '30', pdc: '', discount: '', remarks: '' })
  const [f, setF] = useState(blank)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const submit = async (e) => {
    e.preventDefault()
    if (res(await actions.addBill({ date: f.date, no: f.no, supplier: f.supplier, amount: parseFloat(f.amount) || 0, terms: f.terms, pdcDate: f.pdc, supplierInv: f.supplierInv, remarks: f.remarks, discount: parseFloat(f.discount) || 0 }), `Bill ${f.no} saved.`)) setF({ ...blank(), no: String(parseInt(f.no, 10) + 1) })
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
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save bill</button></div>
      </form>
    </Card>
  )
}

function PayBills({ s }) {
  const res = useResult()
  const open = useMemo(() => billsView(s).filter((b) => b.balance > 0.005).sort((a, b) => (a.due < b.due ? -1 : 1)), [s])
  const [f, setF] = useState({ no: '', amount: '', from: 'bank', method: 'Transfer', date: todayStr(), how: 'one' })
  const [lines, setLines] = useState({})
  const bill = open.find((b) => b.no === f.no.trim()) || null          // the bill that was typed or picked
  const typedNoMatch = f.no.trim() && !bill
  const items = bill ? open.filter((b) => b.supplier === bill.supplier) : []
  const owes = round2(items.reduce((a, b) => a + b.balance, 0))
  const manualTotal = round2(Object.values(lines).reduce((a, v) => a + (parseFloat(v) || 0), 0))
  const amt = f.how === 'choose' ? manualTotal : parseFloat(f.amount) || 0
  const limit = f.how === 'one' ? bill?.balance ?? 0 : owes
  const tooMuch = bill && amt > limit + 0.005
  const preview = f.how === 'auto' ? allocateOldestFirst(items, amt) : null
  const pick = (no) => { setF({ ...f, no, amount: '' }); setLines({}) }
  const submit = async (e) => {
    e.preventDefault()
    if (!bill) return
    const method = f.from === 'bank' ? f.method : null
    let r
    if (f.how === 'one') r = await actions.payBillsManual({ date: f.date, supplier: bill.supplier, from: f.from, method, lines: [{ id: bill.id, amount: amt }] })
    else if (f.how === 'auto') r = await actions.payBills({ date: f.date, supplier: bill.supplier, amount: amt, from: f.from, method })
    else r = await actions.payBillsManual({ date: f.date, supplier: bill.supplier, from: f.from, method, lines: items.map((b) => ({ id: b.id, amount: parseFloat(lines[b.id]) || 0 })).filter((x) => x.amount > 0) })
    if (res(r, `Payment of ${money(amt)} recorded${f.how === 'one' ? ` against bill ${bill.no}` : ''}.`)) { setF({ ...f, amount: '', no: f.how === 'one' ? '' : f.no }); setLines({}) }
  }
  return (
    <Card title="Pay a supplier" right="Pick the bill you are paying. Money leaves the till or the bank in the same step.">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Bill no." id="pb-n">
            <input id="pb-n" list="open-bills" autoComplete="off" placeholder={open.length ? 'Type or pick a bill no.' : 'No open bills'} value={f.no} onChange={(e) => pick(e.target.value)} />
            <datalist id="open-bills">{open.map((b) => <option key={b.id} value={b.no}>{`${b.supplier}, owe ${money(b.balance)}, due ${shortDate(b.due)}`}</option>)}</datalist>
          </Field>
          <Field label="Date" id="pb-d"><input id="pb-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Paid from" id="pb-f">
            <select id="pb-f" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}>
              <option value="bank">Bank (available {money(balance(s, 'bank'))})</option>
              <option value="till">Shop till (available {money(balance(s, 'till'))})</option>
            </select>
          </Field>
          {f.from === 'bank' && <Field label="Bank method" id="pb-x"><select id="pb-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
        </div>

        {typedNoMatch && <div className="callout warn"><span>No open bill has the number <b>{f.no.trim()}</b>. It may be paid already, or the number is different.</span></div>}
        {bill && (
          <div className="invcard">
            <div><span className="muted small">Supplier</span><b>{bill.supplier}</b></div>
            <div><span className="muted small">Bill {bill.no}, {shortDate(bill.date)}</span><b>{money(bill.amount)}</b></div>
            <div><span className="muted small">Already paid{bill.discount ? ' + discount' : ''}</span><b>{money(round2(bill.paid + (bill.discount || 0)))}</b></div>
            <div><span className="muted small">Still owed, due {shortDate(bill.due)}</span><b className="warnc">{money(bill.balance)}</b></div>
            {items.length > 1 && <div className="muted small" style={{ gridColumn: '1 / -1' }}>We owe {bill.supplier} {money(owes)} in total across {items.length} open bills.</div>}
          </div>
        )}

        {bill && <div className="row"><span className="muted small">Apply it to:</span><Tabs value={f.how} onChange={(how) => { setF({ ...f, how, amount: '' }); setLines({}) }} options={[['one', `Bill ${bill.no} only`], ...(items.length > 1 ? [['auto', 'Oldest first, all their bills'], ['choose', 'I choose the bills']] : [])]} /></div>}

        {bill && f.how !== 'choose' && (
          <div className="fgrid"><Field label="Amount paid (AED)" id="pb-a"><input id="pb-a" inputMode="decimal" placeholder={`Up to ${money(limit)}`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <div className="field"><label>&nbsp;</label><button type="button" className="btn" onClick={() => setF({ ...f, amount: String(limit) })}>Fill the full balance</button></div></div>
        )}
        {bill && f.how === 'choose' && (
          <div className="tw"><table>
            <thead><tr><th>Bill</th><th>Due</th><th className="num">Balance</th><th className="num">Pay now</th><th className="num">Balance after</th></tr></thead>
            <tbody>{items.map((b) => (
              <tr key={b.id}><td>{b.no}</td><td>{shortDate(b.due)}</td><td className="num">{money(b.balance)}</td>
                <td className="num"><input style={{ width: 110, textAlign: 'right' }} inputMode="decimal" aria-label={`Pay for bill ${b.no}`} value={lines[b.id] ?? ''} onChange={(e) => setLines({ ...lines, [b.id]: e.target.value })} /></td>
                <td className="num">{money(round2(b.balance - (parseFloat(lines[b.id]) || 0)))}</td></tr>
            ))}<tr className="total"><td colSpan={3}>Total paid</td><td className="num">{money(manualTotal)}</td><td /></tr></tbody>
          </table></div>
        )}
        {f.how === 'auto' && bill && amt > 0 && preview && <div className="callout bank"><span>{preview.parts.map((p) => `Bill ${p.no}: ${money(p.amount)}`).join('   |   ')}{preview.leftover > 0.005 ? `   |   ${money(preview.leftover)} is more than owed` : ''}</span></div>}
        {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(limit)} that is owed{f.how === 'one' ? ` on bill ${bill.no}` : ''}.</span></div>}
        {bill && amt > 0 && !tooMuch && f.how === 'one' && <div className="muted small">After this, bill {bill.no} will owe {money(round2(bill.balance - amt))}{round2(bill.balance - amt) <= 0.005 ? ' and will be marked Paid' : ''}.</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!bill || !(amt > 0) || tooMuch}>Save payment</button></div>
      </form>
    </Card>
  )
}

/** One bill in full: details, the payments made against it, and (while money is still owed) pay it or take a discount. */
export function BillPanel({ s, id, onClose }) {
  const res = useResult()
  const bill = billsView(s).find((b) => b.id === id)
  const [f, setF] = useState({ amount: '', date: todayStr(), from: 'bank', method: 'Transfer' })
  const [cancelling, setCancelling] = useState(false)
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
          <div><h2 id="bp-title" style={{ margin: 0 }}>Bill {bill.no}, {bill.supplier}</h2><div className="muted small">{shortDate(bill.date)}{bill.supplierInv ? ` · their invoice ${bill.supplierInv}` : ''}{bill.pdcDate ? ` · cheque dated ${shortDate(bill.pdcDate)}` : ''}</div></div>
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
            <tbody>{payments.map(({ m, a }) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{nameOf(m.from)}{m.method ? `, ${m.method.toLowerCase()}` : ''}</td><td>{m.by}</td><td className="muted">{m.note}</td><td className="num">{money(a)}</td><td><ReverseLink s={s} entry={m} label="Reverse" /></td></tr>)}</tbody>
          </table></div>
        ) : <div className="muted">Nothing paid yet.</div>}

        {owed ? (
          <form className="stack" onSubmit={save} style={{ marginTop: 16 }}>
            <h3 style={{ margin: 0, fontSize: 14 }}>Pay this bill</h3>
            <div className="fgrid">
              <Field label="Amount (AED)" id="bp-a"><input id="bp-a" inputMode="decimal" placeholder={`Up to ${money(bill.balance)}`} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
              <Field label="Date" id="bp-d"><input id="bp-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
              <Field label="Paid from" id="bp-f"><select id="bp-f" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}><option value="bank">Bank (available {money(balance(s, 'bank'))})</option><option value="till">Shop till (available {money(balance(s, 'till'))})</option></select></Field>
              {f.from === 'bank' && <Field label="Bank method" id="bp-x"><select id="bp-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
            </div>
            {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(bill.balance)} that is owed.</span></div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setF({ ...f, amount: String(bill.balance) })}>Fill the full balance</button>
              <button type="submit" className="btn primary" disabled={!(amt > 0) || tooMuch}>Save payment</button>
            </div>
          </form>
        ) : <div className="callout" style={{ marginTop: 16 }}><span>This bill is settled, so it is locked. If it was entered by mistake, cancel it below.</span></div>}
        {s.user?.role === 'owner' && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <button type="button" className="linkbtn" onClick={() => setCancelling(true)}>Cancel this bill (entered by mistake)</button>
        </div>}
        {cancelling && <ReasonDialog title={`Cancel bill ${bill.no}?`} confirmLabel="Cancel the bill"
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
              <td>{shortDate(b.date)}</td><td>{onOpen ? <button type="button" className="linkbtn invno" onClick={() => onOpen(b.id)} aria-label={`Open bill ${b.no}`}>{b.no}</button> : b.no}</td><td>{b.supplier}{b.pdcDate ? <div className="muted small">Cheque dated {shortDate(b.pdcDate)}</div> : null}</td>
              <td>{b.supplierInv}</td><td>{shortDate(b.due)}</td><td className="num">{money(b.amount)}</td><td className="num">{money(b.paid)}</td>
              <td className="num">{b.discount ? money(b.discount) : ''}</td>
              <td className="num">{money(b.balance)}</td><td><StatusPill status={b.status} /></td><td className="muted">{b.remarks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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