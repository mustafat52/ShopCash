import { useState } from 'react'
import { actions } from '../lib/data'
import { balance, custodyAge, custodyBreakdown, ownerStatement, nameOf, ACCT_NAME } from '../lib/calc'
import { todayStr, diffDays, money, shortDate } from '../lib/dates'
import { Card, Field, Tile, Tabs, useResult, Empty, EntryActions } from '../components'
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
        <span>Spent on expenses</span><span className="num">{money(b.spent)}</span>
        <span>Paid to suppliers</span><span className="num">{money(b.suppliers)}</span>
        {b.kept > 0.005 && <><span>Kept personally (earlier entries)</span><span className="num">{money(b.kept)}</span></>}
      </div>
    </Tile>
  )
}

/** One owner's story: cash received, and where each amount of it went, with the balance he is carrying after every line. */
function OwnerStatement({ s, owner }) {
  const rows = ownerStatement(s, owner)
  const gave = rows.filter((r) => !r.got)
  const byWhere = {}
  for (const r of gave) byWhere[r.where] = (byWhere[r.where] || 0) + r.amount
  if (!rows.length) return <Empty>{ACCT_NAME[owner]} has no cash movements yet.</Empty>
  return (
    <div className="stack">
      <div className="chips" aria-label={`Where ${ACCT_NAME[owner]}'s cash went`}>
        {Object.entries(byWhere).map(([k, v]) => <span key={k} className="chip static">{k}: <b>{money(v)}</b></span>)}
      </div>
      <div className="tw"><table className="stack-tbl">
        <thead><tr><th>Date</th><th>What</th><th>Entered by</th><th className="num">Received</th><th className="num">Gave</th><th className="num">Carrying after</th><th /></tr></thead>
        <tbody>{[...rows].reverse().slice(0, 80).map((r) => (
          <tr key={r.m.id}><td data-label="Date">{shortDate(r.m.date)}</td><td data-label="What">{r.m.note}<div className="muted small">{r.got ? `From ${r.where}` : `To ${r.where}`}</div></td><td data-label="Entered by">{r.m.by}</td>
            <td className="num" data-label="Received">{r.got ? money(r.amount) : '-'}</td><td className="num" data-label="Gave">{r.got ? '-' : money(r.amount)}</td><td className="num" data-label="Carrying after"><b>{money(r.run)}</b></td><td><EntryActions s={s} entry={r.m} /></td></tr>
        ))}</tbody>
      </table></div>
    </div>
  )
}

export default function Custody({ s }) {
  const res = useResult()
  const t = todayStr()
  const [kind, setKind] = useState('take')
  const [view, setView] = useState('all')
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
      <Card title="Cash movements" right="Everything that went in or out of an owner's cash">
        <Tabs value={view} onChange={setView} options={[['all', 'All'], ['ownerA', 'Yusuf'], ['ownerB', 'Hunaid']]} />
        {view !== 'all' ? <OwnerStatement s={s} owner={view} /> : rows.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>What</th><th>From</th><th>To</th><th>Entered by</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{rows.slice(0, 40).map((m) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.note}</td><td>{nameOf(m.from)}</td><td>{nameOf(m.to)}</td><td>{m.by}</td><td className="num">{money(m.amount)}</td><td><EntryActions s={s} entry={m} /></td></tr>)}</tbody>
          </table></div>
        ) : <Empty>No movements yet.</Empty>}
      </Card>
    </>
  )
}