import { useMemo, useState } from 'react'
import { dayTill, salesOn, statusOf } from '../lib/calc'
import { actions } from '../lib/data'
import { todayStr, money, showDate } from '../lib/dates'
import { Card, Tile, Tabs, Field, useResult, ReasonDialog, EntryActions } from '../components'
import { uniqueNames } from '../lib/names'
import { isUnnamed } from '../lib/export'
import { SaleForm, SalesTable, EditInvoice } from './Sales'
import { Settle } from './Settle'
import { CATEGORIES } from './Expenses'
import { CountForm, CloseReminder, UnclosedNotice } from './DayClose'

function Collect({ s }) {
  const res = useResult()
  const t = todayStr()
  const items = useMemo(() => s.acctView.openInvoices.map((i) => ({ ...i, status: statusOf(i.balance, i.due, t) })), [s.acctView, t])
  const names = useMemo(() => uniqueNames(s.acctView.customers.filter((c) => !isUnnamed(c))), [s.acctView])
  const [m, setM] = useState({ mode: 'Cash', method: 'Transfer' })
  const onSave = async ({ party, lines, amount }) => res(await actions.acctReceive({ customer: party, mode: m.mode, method: m.mode === 'Bank' ? m.method : null, lines }), `Payment of ${money(amount)} from ${party} recorded.`)
  return (
    <Card title="Collect a payment" right="For a customer who owes from an earlier credit sale">
      <Settle s={s} kind="customer" items={items} names={names} onSave={onSave} history={false}>
        <Field label="Received into" id="ac-m"><select id="ac-m" value={m.mode} onChange={(e) => setM({ ...m, mode: e.target.value })}><option value="Cash">Shop till (cash)</option><option value="Bank">Bank (transfer or cheque)</option></select></Field>
        {m.mode === 'Bank' && <Field label="Bank method" id="ac-x"><select id="ac-x" value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })}><option>Transfer</option><option>Cheque</option></select></Field>}
      </Settle>
    </Card>
  )
}

function PaySupplier({ s, till }) {
  const res = useResult()
  const t = todayStr()
  const items = useMemo(() => s.acctView.openBills.map((b) => ({ ...b, status: statusOf(b.balance, b.due, t) })), [s.acctView, t])
  const names = useMemo(() => uniqueNames(s.acctView.suppliers), [s.acctView])
  const onSave = async ({ party, lines, amount }) => res(await actions.acctPaySupplier({ supplier: party, lines }), `Payment of ${money(amount)} to ${party} recorded. It came out of the shop till.`)
  return (
    <Card title="Pay a supplier" right="Paid in cash from the shop till">
      <Settle s={s} kind="supplier" items={items} names={names} onSave={onSave} history={false} limit={till} limitLabel="The shop till">
        <div className="field"><label>Paid from</label><div className="static">Shop till (holds {money(till)})</div></div>
      </Settle>
      <div className="muted small" style={{ marginTop: 10 }}>Payments from the bank or from an owner's cash are made by an owner.</div>
    </Card>
  )
}

function Expense({ s, till }) {
  const res = useResult()
  const [f, setF] = useState({ category: 'Daily', note: '', amount: '' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amt = parseFloat(f.amount) || 0
  const submit = async (e) => {
    e.preventDefault()
    if (!(amt > 0)) { res({ error: 'Enter the amount.' }); return }
    if (amt > till + 0.005) { res({ error: `The shop till only holds ${money(till)}.` }); return }
    if (res(await actions.acctExpense({ amount: amt, category: f.category, note: f.note }), `Expense of ${money(amt)} saved. It came out of the shop till.`)) setF({ ...f, note: '', amount: '' })
  }
  return (
    <Card title="Record an expense" right="Paid in cash from the shop till">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Category" id="ae-c"><select id="ae-c" value={f.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="What was it for" id="ae-n"><input id="ae-n" value={f.note} placeholder="Tea, fuel, repair" onChange={(e) => set('note', e.target.value)} /></Field>
          <Field label="Amount (AED)" id="ae-a"><input id="ae-a" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          <div className="field"><label>Paid from</label><div className="static">Shop till (holds {money(till)})</div></div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save expense</button></div>
      </form>
    </Card>
  )
}

const LOG_TITLE = { receipt: 'Collected from customers', payment: 'Paid to suppliers', expense: 'Expenses' }

function TodayLog({ s }) {
  const log = s.acctView.todayLog
  if (!log.length) return null
  return (
    <Card title="Other entries today" right="Collections, supplier payments and expenses">
      <div className="tw"><table className="stack-tbl">
        <thead><tr><th>Type</th><th>Details</th><th>Where</th><th className="num">Amount</th><th></th></tr></thead>
        <tbody>{log.map((m) => <tr key={m.id}><td data-label="Type">{LOG_TITLE[m.kind]}</td><td data-label="Details">{m.note}</td><td data-label="Where">{m.from === 'bank' || m.to === 'bank' ? 'Bank' : 'Till'}</td><td className="num" data-label="Amount">{money(m.amount)}</td><td className="num"><EntryActions s={s} entry={{ ...m, date: todayStr() }} /></td></tr>)}</tbody>
      </table></div>
      <div className="muted small" style={{ marginTop: 8 }}>A wrong customer payment can be edited or deleted here. Supplier payments and expenses are corrected by an owner, so tell one if something there is not right.</div>
    </Card>
  )
}

export default function Accountant({ s }) {
  const t = todayStr()
  const [editInv, setEditInv] = useState(null)
  const [delInv, setDelInv] = useState(null)
  const d = dayTill(s, t)
  const today = salesOn(s, t)
  const [tab, setTab] = useState('sale')
  return (
    <>
      <div className="topbar"><div><h1>Today's register, {showDate(t)}</h1><div className="muted">Record sales, collect payments, pay suppliers and note expenses. The shop till figures update by themselves.</div></div></div>
      <UnclosedNotice s={s} />
      <CloseReminder s={s} count={<button type="button" className="btn sm" onClick={() => document.getElementById('endcount')?.scrollIntoView({ behavior: 'smooth' })}>Count the till</button>} />
      <div className="tiles">
        <Tile kind="cash" label="Shop till, opening" value={money(d.opening)} sub="Cash at the start of today" />
        <Tile kind="cash" label="Shop till, closing" value={money(d.closing)} sub="Opening plus today's cash movements" />
        <Tile small label="Sales today" value={money(today.total)} sub={`${today.rows.length} invoice(s)`} />
      </div>
      <Tabs value={tab} onChange={setTab} options={[['sale', 'New sale'], ['collect', 'Collect payment'], ['pay', 'Pay supplier'], ['expense', 'Expense']]} />
      {tab === 'sale' && <SaleForm s={s} fixedDate />}
      {tab === 'collect' && <Collect s={s} />}
      {tab === 'pay' && <PaySupplier s={s} till={d.closing} />}
      {tab === 'expense' && <Expense s={s} till={d.closing} />}
      <Card title="Today's sales" right="You can correct or delete a sale entered today">
        <SalesTable rows={today.rows} empty="No sales recorded yet today." rowActions={(i) => <span className="row" style={{ gap: 12, justifyContent: 'flex-end' }}>
          <button type="button" className="linkbtn" onClick={() => { setEditInv(i); setTimeout(() => document.getElementById('ei-c')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }}>Edit</button>
          <button type="button" className="linkbtn danger" onClick={() => setDelInv(i)}>Delete</button></span>} />
        {editInv && <EditInvoice key={editInv.id} s={s} inv={editInv} customers={uniqueNames(s.acctView.customers.filter((c) => !isUnnamed(c)))} onDone={() => setEditInv(null)} />}
        {delInv && <ReasonDialog title={`Delete invoice ${delInv.no}?`} confirmLabel="Delete the sale"
          text={`${delInv.customer}, ${money(delInv.amount)}. The sale and the money received on it are removed, so the shop till figure goes down by what was received. An owner can see it in the Activity log.`}
          onConfirm={(reason) => actions.voidSale({ id: delInv.id, reason })} onClose={() => setDelInv(null)} />}
      </Card>
      <TodayLog s={s} />
      <Card title="End of day count" id="endcount"><CountForm s={s} date={t} /></Card>
    </>
  )
}