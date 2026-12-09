import { useMemo, useState } from 'react'
import { actions, allocateOldestFirst, nextBillNo } from '../lib/data'
import { billsView, balance, searchTotals } from '../lib/calc'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Card, Field, StatusPill, Tabs, KV, useResult, Empty } from '../components'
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
  const open = useMemo(() => billsView(s).filter((b) => b.balance > 0.005), [s])
  const suppliers = [...new Set(open.map((b) => b.supplier))]
  const [f, setF] = useState({ supplier: '', amount: '', from: 'bank', method: 'Transfer', date: todayStr(), how: 'auto' })
  const [lines, setLines] = useState({})
  const items = open.filter((b) => b.supplier === f.supplier).sort((a, b) => (a.due < b.due ? -1 : 1))
  const owes = round2(items.reduce((a, b) => a + b.balance, 0))
  const manualTotal = round2(Object.values(lines).reduce((a, v) => a + (parseFloat(v) || 0), 0))
  const amt = f.how === 'auto' ? parseFloat(f.amount) || 0 : manualTotal
  const preview = allocateOldestFirst(items, amt)
  const submit = async (e) => {
    e.preventDefault()
    const method = f.from === 'bank' ? f.method : null
    const r = f.how === 'auto'
      ? await actions.payBills({ date: f.date, supplier: f.supplier, amount: amt, from: f.from, method })
      : await actions.payBillsManual({ date: f.date, supplier: f.supplier, from: f.from, method, lines: items.map((b) => ({ id: b.id, amount: parseFloat(lines[b.id]) || 0 })).filter((x) => x.amount > 0) })
    if (res(r, `Payment of ${money(amt)} recorded.`)) { setF({ ...f, amount: '' }); setLines({}) }
  }
  return (
    <Card title="Pay a supplier" right="Money leaves the till or the bank in the same step. No second entry.">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Supplier" id="pb-s"><select id="pb-s" value={f.supplier} onChange={(e) => { setF({ ...f, supplier: e.target.value }); setLines({}) }}><option value="">Choose a supplier</option>{suppliers.map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Date" id="pb-d"><input id="pb-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Paid from" id="pb-f">
            <select id="pb-f" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}>
              <option value="bank">Bank (available {money(balance(s, 'bank'))})</option>
              <option value="till">Shop till (available {money(balance(s, 'till'))})</option>
            </select>
          </Field>
          {f.from === 'bank' && <Field label="Bank method" id="pb-x"><select id="pb-x" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
        </div>
        <div className="row"><span className="muted small">Apply it:</span><Tabs value={f.how} onChange={(how) => setF({ ...f, how })} options={[['auto', 'Oldest first'], ['choose', 'I choose the bills']]} /></div>
        {f.how === 'auto' ? (
          <div className="fgrid"><Field label="Amount (AED)" id="pb-a"><input id="pb-a" inputMode="decimal" placeholder={f.supplier ? `Owe ${money(owes)}` : '0.00'} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field></div>
        ) : f.supplier ? (
          <div className="tw"><table>
            <thead><tr><th>Bill</th><th>Due</th><th className="num">Balance</th><th className="num">Pay now</th><th className="num">Balance after</th></tr></thead>
            <tbody>{items.map((b) => (
              <tr key={b.id}><td>{b.no}</td><td>{shortDate(b.due)}</td><td className="num">{money(b.balance)}</td>
                <td className="num"><input style={{ width: 110, textAlign: 'right' }} inputMode="decimal" aria-label={`Pay for bill ${b.no}`} value={lines[b.id] ?? ''} onChange={(e) => setLines({ ...lines, [b.id]: e.target.value })} /></td>
                <td className="num">{money(round2(b.balance - (parseFloat(lines[b.id]) || 0)))}</td></tr>
            ))}<tr className="total"><td colSpan={3}>Total paid</td><td className="num">{money(manualTotal)}</td><td /></tr></tbody>
          </table></div>
        ) : <div className="muted">Choose a supplier to see their open bills.</div>}
        {f.how === 'auto' && f.supplier && amt > 0 && <div className="callout bank"><span>{preview.parts.map((p) => `Bill ${p.no}: ${money(p.amount)}`).join('   |   ')}{preview.leftover > 0.005 ? `   |   ${money(preview.leftover)} is more than owed` : ''}</span></div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!f.supplier || !(amt > 0)}>Save payment</button></div>
      </form>
    </Card>
  )
}

export function BillsTable({ rows }) {
  if (!rows.length) return <Empty>No bills.</Empty>
  return (
    <div className="tw">
      <table>
        <thead><tr><th>Date</th><th>Bill</th><th>Supplier</th><th>Their inv.</th><th>Due</th><th className="num">Amount</th><th className="num">Paid</th><th className="num">Discount</th><th className="num">Balance</th><th>Status</th><th>Remarks</th></tr></thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id}>
              <td>{shortDate(b.date)}</td><td>{b.no}</td><td>{b.supplier}{b.pdcDate ? <div className="muted small">Cheque dated {shortDate(b.pdcDate)}</div> : null}</td>
              <td>{b.supplierInv}</td><td>{shortDate(b.due)}</td><td className="num">{money(b.amount)}</td><td className="num">{money(b.paid)}</td>
              <td className="num"><DiscountCell kind="bill" item={b} /></td>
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
  const rows = all.filter((b) => (st === 'All' || (st === 'Open' ? b.balance > 0.005 : b.status === st)) && (!q || `${b.supplier} ${b.no} ${b.supplierInv}`.toLowerCase().includes(q.toLowerCase())))
  const t = searchTotals(rows)
  return (
    <>
      <div className="topbar"><div><h1>Purchases and bills</h1><div className="muted">What we owe suppliers, and every payment against it</div></div></div>
      <BillForm s={s} />
      <PayBills s={s} />
      <Card title="Search and follow up" right={`${rows.length} shown`}>
        <div className="row" style={{ marginBottom: 12 }}>
          <input style={{ maxWidth: 280 }} placeholder="Supplier name or invoice no." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bills" />
          <div className="seg" role="group" aria-label="Filter">
            {['All', 'Open', 'Overdue', 'Due soon', 'Paid'].map((x) => <button key={x} className={st === x ? 'on' : ''} onClick={() => setSt(x)}>{x}</button>)}
          </div>
        </div>
        <div className="cols2" style={{ marginBottom: 14 }}>
          <KV rows={[['Matching invoices found', t.count], ['Total invoice amount', money(t.amount)], ['Total already paid', money(t.paid)], ['Total still pending', money(t.pending), t.pending ? 'warnc' : '']]} />
          <KV rows={[['Pending invoices', t.pendingCount], ['Overdue amount', money(t.overdue), t.overdue ? 'bad' : ''], ['Earliest pending due date', t.earliest ? shortDate(t.earliest) : 'None']]} />
        </div>
        <BillsTable rows={rows.slice(0, 80)} />
      </Card>
    </>
  )
}
