import { useState } from 'react'
import { actions } from '../lib/data'
import { balance, bankLedger } from '../lib/calc'
import { ChequesCard } from './Cheques'
import { money, shortDate, round2, todayStr } from '../lib/dates'
import { Card, Tile, Field, useResult, Empty, EntryActions, ExportButton } from '../components'
import { PartyName } from '../party'

function BankEntry() {
  const res = useResult()
  const t = todayStr()
  const [f, setF] = useState({ date: t, type: 'charge', party: '', amount: '', note: '', method: 'Transfer' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const submit = async (e) => {
    e.preventDefault()
    if (res(await actions.addBankEntry({ date: f.date, type: f.type, party: f.party, amount: parseFloat(f.amount) || 0, note: f.note, method: f.method }), 'Bank entry saved.')) setF({ ...f, party: '', amount: '', note: '' })
  }
  return (
    <Card title="Record a bank-only entry" right="For things that never touch the till: charges, direct deposits, direct payments">
      <form className="stack" onSubmit={submit}>
        <div className="fgrid">
          <Field label="Date" id="be-d"><input id="be-d" type="date" max={t} value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Type" id="be-t"><select id="be-t" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="charge">Bank charge</option><option value="in">Money in (other)</option><option value="out">Money out (other)</option></select></Field>
          <Field label="Paid by cheque or transfer" id="be-m"><select id="be-m" value={f.method} onChange={(e) => set('method', e.target.value)}><option>Transfer</option><option>Cheque</option></select></Field>
          <Field label="Name" id="be-p"><input id="be-p" value={f.party} onChange={(e) => set('party', e.target.value)} /></Field>
          <Field label="Amount (AED)" id="be-a"><input id="be-a" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          <Field label="Note" id="be-n"><input id="be-n" value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit">Save</button></div>
      </form>
    </Card>
  )
}

function Ledger({ s }) {
  const rows = bankLedger(s)
  const shown = rows.slice(-120).reverse()
  return (
    <Card title="Bank ledger" right={<span className="row" style={{ gap: 10 }}>{rows.length} entries, newest first <ExportButton name="bank-ledger" rows={rows} columns={[['Date', (m) => m.date], ['Type', (m) => m.type], ['Details', (m) => m.note], ['In', (m) => m.inn || ''], ['Out', (m) => m.out || ''], ['Balance', (m) => m.running]]} /></span>}>
      {shown.length ? (
        <div className="tw"><table>
          <thead><tr><th>Date</th><th>Type</th><th>Details</th><th className="num">In</th><th className="num">Out</th><th className="num">Balance</th><th /></tr></thead>
          <tbody>{shown.map((m) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.type}</td><td>{m.note}</td><td className="num">{m.inn ? money(m.inn) : ''}</td><td className="num">{m.out ? money(m.out) : ''}</td><td className="num">{money(m.running)}</td><td><EntryActions s={s} entry={m} /></td></tr>)}</tbody>
        </table></div>
      ) : <Empty>No bank entries yet.</Empty>}
    </Card>
  )
}

/** Money already promised to suppliers by cheque that has not left the bank yet, grouped by the month it will clear. */
function ChequesAhead({ s }) {
  const waiting = (s.cheques || []).filter((c) => !c.clearedOn)
  if (!waiting.length) return null
  const by = new Map()
  for (const c of waiting) { const k = c.date.slice(0, 7); const o = by.get(k) || { k, n: 0, v: 0, who: new Set() }; o.n += 1; o.v = round2(o.v + c.amount); o.who.add(c.supplier); by.set(k, o) }
  const months = [...by.values()].sort((a, b) => (a.k < b.k ? -1 : 1))
  const label = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const t = todayStr()
  return (
    <Card title="Cheques that will leave the bank" right={`${waiting.length} cheque${waiting.length === 1 ? '' : 's'} waiting`}>
      <div className="tw"><table className="dr-tbl">
        <thead><tr><th>Month</th><th className="num">Cheques</th><th>Suppliers</th><th className="num">Amount</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.k}><td><b>{label(m.k)}</b>{m.k < t.slice(0, 7) && <span className="bad small"> overdue</span>}</td><td className="num">{m.n}</td><td className="muted">{[...m.who].map((n, i) => <span key={n}>{i ? ', ' : ''}<PartyName kind="supplier" name={n} /></span>)}</td><td className="num"><b>{money(m.v)}</b></td></tr>)}</tbody>
      </table></div>
    </Card>
  )
}

export default function Bank({ s }) {
  const bank = balance(s, 'bank')
  const waiting = round2((s.cheques || []).filter((c) => !c.clearedOn).reduce((a, c) => a + c.amount, 0))
  return (
    <>
      <div className="topbar"><div><h1>Bank</h1><div className="muted">Bank entries are created by the sales, payments and cash deposits you already recorded. Cheques you have issued are shown here until they clear.</div></div></div>
      <div className="tiles">
        <Tile kind="bank" label="Bank balance" value={money(bank)} sub="Calculated from recorded entries" />
        <Tile label="Cheques waiting to clear" value={money(waiting)} sub={waiting ? 'Will leave the bank on their cheque dates' : 'None issued'} subClass={waiting ? 'warnc' : 'ok'} />
        <Tile label="Bank after all cheques clear" value={money(round2(bank - waiting))} sub={bank - waiting < 0 ? 'Not enough in the bank to cover them' : 'Balance once every cheque is cashed'} subClass={bank - waiting < 0 ? 'bad' : ''} />
      </div>
      <ChequesAhead s={s} />
      <ChequesCard s={s} />
      <BankEntry />
      <Ledger s={s} />
    </>
  )
}