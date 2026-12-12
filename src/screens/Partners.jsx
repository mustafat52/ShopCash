import { useState } from 'react'
import { actions } from '../lib/data'
import { partnerBalances, balance, nameOf } from '../lib/calc'
import { todayStr, money, shortDate } from '../lib/dates'
import { Card, Field, Tabs, useResult, Empty, ReverseLink } from '../components'

function OpeningCell({ p }) {
  const res = useResult()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState('')
  if (!edit) return <span>{money(p.opening)} <button className="linkbtn" onClick={() => { setV(p.opening || ''); setEdit(true) }}>Change</button></span>
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
      <input style={{ width: 100 }} inputMode="decimal" aria-label={`Opening balance due for ${p.name}`} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn sm" onClick={async () => { if (res(await actions.setPartnerOpening({ partner: p.acct, amount: parseFloat(v) || 0 }), 'Opening balance saved.')) setEdit(false) }}>Save</button>
    </span>
  )
}

export default function Partners({ s }) {
  const res = useResult()
  const t = todayStr()
  const [kind, setKind] = useState('withdraw')
  const [f, setF] = useState({ partner: 'ownerA', source: 'till', amount: '', note: '', date: t })
  const bals = partnerBalances(s)
  const rows = s.movements.filter((m) => m.partner && (m.kind === 'draw' || m.kind === 'repay' || m.kind === 'keep')).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
  const submit = async (e) => {
    e.preventDefault()
    if (res(await actions.partnerMove({ date: f.date, kind, partner: f.partner, amount: parseFloat(f.amount) || 0, source: f.source, note: f.note }), kind === 'withdraw' ? 'Withdrawal saved.' : 'Repayment saved.')) setF({ ...f, amount: '', note: '' })
  }
  const holds = f.source === 'carried' ? balance(s, f.partner) : balance(s, f.source)
  const label = f.source === 'carried' ? 'cash they are carrying' : f.source === 'till' ? 'the shop till' : 'the bank'
  return (
    <>
      <div className="topbar"><div><h1>Partner withdrawals</h1><div className="muted">Money partners take for personal use, and what they have repaid</div></div></div>
      <Card title="What each partner owes the business" right="Opening balance + withdrawn - repaid">
        <div className="tw"><table>
          <thead><tr><th>Partner</th><th className="num">Opening balance due</th><th className="num">Total withdrawn</th><th className="num">Total repaid</th><th className="num">Current balance due</th></tr></thead>
          <tbody>
            {bals.map((p) => <tr key={p.acct}><td>{p.name}</td><td className="num"><OpeningCell p={p} /></td><td className="num">{money(p.withdrawn)}</td><td className="num">{money(p.repaid)}</td><td className="num"><b>{money(p.due)}</b></td></tr>)}
            <tr className="total"><td>Total</td><td className="num">{money(bals.reduce((a, p) => a + p.opening, 0))}</td><td className="num">{money(bals.reduce((a, p) => a + p.withdrawn, 0))}</td><td className="num">{money(bals.reduce((a, p) => a + p.repaid, 0))}</td><td className="num">{money(bals.reduce((a, p) => a + p.due, 0))}</td></tr>
          </tbody>
        </table></div>
      </Card>
      <Card title="Record a withdrawal or repayment" right="Cash taken home from Cash with owners also counts as a withdrawal">
        <form className="stack" onSubmit={submit}>
          <Tabs value={kind} onChange={setKind} options={[['withdraw', 'Partner withdrew money'], ['repay', 'Partner repaid money']]} />
          <div className="fgrid">
            <Field label="Partner" id="pw-p"><select id="pw-p" value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })}><option value="ownerA">Yusuf</option><option value="ownerB">Hunaid</option></select></Field>
            <Field label="Date" id="pw-d"><input id="pw-d" type="date" max={t} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
            <Field label={kind === 'withdraw' ? 'Taken from' : 'Paid into'} id="pw-s">
              <select id="pw-s" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>
                <option value="till">Shop till</option><option value="bank">Bank</option><option value="carried">Cash the partner is carrying</option>
              </select>
            </Field>
            <Field label="Amount (AED)" id="pw-a"><input id="pw-a" inputMode="decimal" placeholder={kind === 'withdraw' ? `${money(holds)} in ${label}` : '0.00'} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Purpose or note" id="pw-n"><input id="pw-n" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save</button></div>
        </form>
      </Card>
      <Card title="All entries">
        {rows.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Partner</th><th>Type</th><th>Note</th><th>Money moved</th><th>Entered by</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>{rows.slice(0, 80).map((m) => (
              <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.partner === 'ownerA' ? 'Yusuf' : 'Hunaid'}</td><td>{m.kind === 'repay' ? 'Repayment' : 'Withdrawal'}</td><td>{m.note}</td><td>{nameOf(m.from)} to {nameOf(m.to)}</td><td>{m.by}</td><td className="num">{money(m.amount)}</td><td><ReverseLink s={s} entry={m} /></td></tr>
            ))}</tbody>
          </table></div>
        ) : <Empty>No entries yet.</Empty>}
      </Card>
    </>
  )
}