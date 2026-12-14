import { useState } from 'react'
import { actions } from '../lib/data'
import { balance, custodyAge, custodyBreakdown, nameOf, ACCT_NAME } from '../lib/calc'
import { todayStr, diffDays, money, shortDate } from '../lib/dates'
import { Card, Field, Tile, useResult, Empty, ReverseLink } from '../components'
import { CATEGORIES } from './Expenses'

const KINDS = [
  ['take', 'Took cash from till'], ['deposit', 'Deposited in bank'], ['return', 'Returned to till'],
  ['spend', 'Spent on business'],
]

function OwnerCard({ s, o }) {
  const bal = balance(s, o), since = custodyAge(s, o), b = custodyBreakdown(s, o)
  const days = since ? diffDays(todayStr(), since) : 0
  return (
    <Tile kind="cash" label={`${ACCT_NAME[o]} is carrying`} value={money(bal)} sub={bal > 0.005 ? (days >= 1 ? `Since ${shortDate(since)}, ${days} day(s) not banked` : 'Taken today') : 'Nothing carried'} subClass={bal > 0.005 && days >= 1 ? 'bad' : ''}>
      <div className="kv small" style={{ marginTop: 10 }}>
        <span>Taken in total</span><span className="num">{money(b.taken)}</span>
        <span>Deposited</span><span className="num">{money(b.deposited)}</span>
        <span>Returned to till</span><span className="num">{money(b.returned)}</span>
        <span>Spent for business</span><span className="num">{money(b.spent)}</span>
        {b.kept > 0.005 && <><span>Kept personally (earlier entries)</span><span className="num">{money(b.kept)}</span></>}
      </div>
    </Tile>
  )
}

export default function Custody({ s }) {
  const res = useResult()
  const t = todayStr()
  const [kind, setKind] = useState('take')
  const [f, setF] = useState({ owner: 'ownerA', amount: '', note: '', category: 'Miscellaneous', date: t })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const submit = async (e) => {
    e.preventDefault()
    if (res(await actions.moveCash({ date: f.date, kind, owner: f.owner, amount: parseFloat(f.amount) || 0, note: f.note, category: f.category }), 'Cash movement saved. Balances updated.')) setF({ ...f, amount: '', note: '' })
  }
  const bankKind = kind === 'deposit'
  const rows = s.movements.filter((m) => ['ownerA', 'ownerB'].includes(m.from) || ['ownerA', 'ownerB'].includes(m.to)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
  return (
    <>
      <div className="topbar"><div><h1>Cash with owners</h1><div className="muted">Cash taken from the till, until it is banked, returned, spent or used to pay a supplier</div></div></div>
      <div className="tiles"><OwnerCard s={s} o="ownerA" /><OwnerCard s={s} o="ownerB" /></div>
      <Card title="Record a cash movement" right={bankKind ? 'A deposit also appears on the bank side. No second entry.' : ''}>
        <form className="stack" onSubmit={submit}>
          <div className="chips" role="group" aria-label="What happened">
            {KINDS.map(([k, l]) => <button type="button" key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l}</button>)}
          </div>
          <div className="fgrid">
            <Field label="Owner" id="cu-o"><select id="cu-o" value={f.owner} onChange={(e) => set('owner', e.target.value)}><option value="ownerA">Yusuf</option><option value="ownerB">Hunaid</option></select></Field>
            <Field label="Date" id="cu-d"><input id="cu-d" type="date" max={t} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
            <Field label="Amount (AED)" id="cu-a"><input id="cu-a" inputMode="decimal" placeholder={kind === 'take' ? `Till holds ${money(balance(s, 'till'))}` : `${nameOf(f.owner)} holds ${money(balance(s, f.owner))}`} value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
            {kind === 'spend' && <Field label="Expense category" id="cu-c"><select id="cu-c" value={f.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>}
            <Field label="Note (optional)" id="cu-n"><input id="cu-n" value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save</button></div>
        </form>
      </Card>
      <Card title="Cash movements">
        {rows.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>What</th><th>From</th><th>To</th><th>Entered by</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{rows.slice(0, 40).map((m) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.note}</td><td>{nameOf(m.from)}</td><td>{nameOf(m.to)}</td><td>{m.by}</td><td className="num">{money(m.amount)}</td><td><ReverseLink s={s} entry={m} /></td></tr>)}</tbody>
          </table></div>
        ) : <Empty>No movements yet.</Empty>}
      </Card>
    </>
  )
}