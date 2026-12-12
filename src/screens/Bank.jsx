import { useState } from 'react'
import { actions } from '../lib/data'
import { statementInfo, nameOf, bankLedger } from '../lib/calc'
import { money, shortDate, round2, todayStr } from '../lib/dates'
import { Card, Tile, Field, useResult, Empty, ReverseLink, ExportButton } from '../components'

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
          <tbody>{shown.map((m) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.type}</td><td>{m.note}</td><td className="num">{m.inn ? money(m.inn) : ''}</td><td className="num">{m.out ? money(m.out) : ''}</td><td className="num">{money(m.running)}</td><td><ReverseLink s={s} entry={m} /></td></tr>)}</tbody>
        </table></div>
      ) : <Empty>No bank entries yet.</Empty>}
    </Card>
  )
}

const SAMPLE = `date,description,in,out\n${todayStr()},Transfer from Sample Contracting LLC,2400,0\n${todayStr()},Wire fee,0,12`

export default function Bank({ s }) {
  const res = useResult()
  const st = statementInfo(s)
  const [text, setText] = useState('')
  const diff = round2(st.stmtBalance - st.sysBalance)
  const pending = st.notOnStatement.filter((m) => true)
  return (
    <>
      <div className="topbar"><div><h1>Bank</h1><div className="muted">Bank entries are created by the sales, payments and cash deposits you already recorded. Here you only match them to the statement.</div></div>
        <button className="btn dark" onClick={async () => res(await actions.autoMatch(), 'Matching finished.')}>Auto-match lines</button></div>
      <div className="tiles">
        <Tile kind="bank" label="Bank balance in the system" value={money(st.sysBalance)} sub="Calculated" />
        <Tile kind="bank" label="Bank statement balance" value={money(st.stmtBalance)} sub="Opening plus imported lines" />
        <Tile label="Difference" value={money(diff)} sub={diff === 0 ? 'Fully balanced' : 'Explained by the items below'} subClass={diff === 0 ? 'ok' : 'warnc'} />
      </div>
      <Card title="On the statement, not in our records" right={`${st.unmatchedLines.length} line(s)`}>
        {st.unmatchedLines.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Description</th><th className="num">In</th><th className="num">Out</th><th>Record it as</th></tr></thead>
            <tbody>{st.unmatchedLines.map((l) => (
              <tr key={l.id}><td>{shortDate(l.date)}</td><td>{l.desc}</td><td className="num">{l.in ? money(l.in) : ''}</td><td className="num">{l.out ? money(l.out) : ''}</td>
                <td>{l.out > 0 ? <button className="btn sm" onClick={async () => res(await actions.recordFromLine(l.id, 'charge'), 'Recorded as a bank charge.')}>Bank charge</button>
                  : <span className="row" style={{ gap: 6 }}><button className="btn sm" onClick={async () => res(await actions.recordFromLine(l.id, 'receipt'), 'Recorded as a customer receipt.')}>Customer receipt</button><button className="btn sm" onClick={async () => res(await actions.recordFromLine(l.id, 'other'), 'Recorded.')}>Other</button></span>}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <div className="callout good">Every statement line is matched.</div>}
      </Card>
      <Card title="In our records, not yet on the statement" right={`${pending.length} item(s)`}>
        {pending.length ? (
          <div className="tw"><table>
            <thead><tr><th>Date</th><th>Entry</th><th>Direction</th><th className="num">Amount</th></tr></thead>
            <tbody>{pending.map((m) => <tr key={m.id}><td>{shortDate(m.date)}</td><td>{m.note}</td><td>{m.to === 'bank' ? `In from ${nameOf(m.from)}` : `Out to ${nameOf(m.to)}`}</td><td className="num">{money(m.amount)}</td></tr>)}</tbody>
          </table></div>
        ) : <Empty>Nothing waiting for the bank.</Empty>}
      </Card>
      <BankEntry />
      <Ledger s={s} />
      <Card title="Import statement lines" right="Paste CSV: date, description, money in, money out">
        <div className="stack">
          <textarea rows={5} style={{ padding: 10 }} aria-label="Statement CSV" placeholder={SAMPLE} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setText(SAMPLE)}>Use sample lines</button>
            <button className="btn primary" onClick={async () => { if (res(await actions.importStatement(text), 'Lines imported.')) { setText(''); await actions.autoMatch() } }}>Import and match</button>
          </div>
        </div>
      </Card>
    </>
  )
}