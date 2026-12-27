import { useState } from 'react'
import { actions } from '../lib/data'
import { balance, nameOf, ACCT_NAME } from '../lib/calc'
import { todayStr, money, shortDate, monthStart, round2 } from '../lib/dates'
import { Card, Field, useResult, Empty, EntryActions, ExportButton } from '../components'
import { PaidFromNote } from './Purchases'

export const CATEGORIES = ['Direct', 'Indirect', 'Miscellaneous', 'Daily']

export default function Expenses({ s }) {
  const res = useResult()
  const t = todayStr()
  const [f, setF] = useState({ date: t, category: 'Daily', note: '', amount: '', from: 'till' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const rows = s.movements.filter((m) => m.to === 'expense').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
  const month = rows.filter((m) => m.date >= monthStart(t))
  const totals = CATEGORIES.map((c) => ({ c, v: round2(month.filter((m) => m.category === c).reduce((a, m) => a + m.amount, 0)) }))
  const have = balance(s, f.from)
  const amt = parseFloat(f.amount) || 0
  const submit = async (e) => {
    e.preventDefault()
    if (!(amt > 0)) { res({ error: 'Enter the amount.' }); return }
    if (amt > have + 0.005) { res({ error: `${ACCT_NAME[f.from]} only holds ${money(have)}. Lower the amount or pay from somewhere else.` }); return }
    const owner = f.from === 'ownerA' || f.from === 'ownerB'
    if (res(await actions.addExpense({ date: f.date, from: f.from, amount: amt, category: f.category, note: f.note }), owner ? `Expense saved. ${ACCT_NAME[f.from]} now carries ${money(round2(have - amt))}.` : 'Expense saved.')) setF({ ...f, note: '', amount: '' })
  }
  return (
    <>
      <div className="topbar"><div><h1>Expenses</h1><div className="muted">Pick where the money came from. It leaves that place in the same step.</div></div></div>
      <Card title="Record an expense">
        <form className="stack" onSubmit={submit}>
          <div className="fgrid">
            <Field label="Date" id="ex-d"><input id="ex-d" type="date" max={t} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Category" id="ex-c"><select id="ex-c" value={f.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Description" id="ex-n"><input id="ex-n" value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="What was it for" /></Field>
            <Field label="Amount (AED)" id="ex-a"><input id="ex-a" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
            <Field label="Paid from" id="ex-f">
              <select id="ex-f" value={f.from} onChange={(e) => set('from', e.target.value)}>
                {['till', 'bank', 'ownerA', 'ownerB'].map((a) => <option key={a} value={a}>{a === 'till' ? 'Shop till, cash' : a === 'bank' ? 'Bank, transfer' : `${ACCT_NAME[a]}, carrying`} {money(balance(s, a))}</option>)}
              </select>
            </Field>
          </div>
          <PaidFromNote who={f.from} have={have} amt={amt} what="expense" />
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save expense</button></div>
        </form>
      </Card>
      <div className="tiles">
        {totals.map((x) => (
          <div key={x.c} className="tile sm"><div className="lab">{x.c}, this month</div><div className="val">{money(x.v)}</div></div>
        ))}
      </div>
      <Card title="All expenses" right={<span className="row" style={{ gap: 10 }}>{rows.length} entries <ExportButton name="expenses" rows={rows} columns={[['Date', (m) => m.date], ['Category', (m) => m.category || 'Indirect'], ['Description', (m) => m.note], ['Paid from', (m) => nameOf(m.from)], ['Amount', (m) => m.amount], ['Entered by', (m) => m.by]]} /></span>}>
        {rows.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Paid from</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{rows.slice(0, 80).map((m) => (
              <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.category || 'Indirect'}</td><td>{m.note}</td><td>{nameOf(m.from)}</td><td className="num">{money(m.amount)}</td><td><EntryActions s={s} entry={m} /></td></tr>
            ))}</tbody>
          </table></div>
        ) : <Empty>No expenses yet.</Empty>}
      </Card>
    </>
  )
}