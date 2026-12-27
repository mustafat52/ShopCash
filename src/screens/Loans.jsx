import { useState } from 'react'
import { actions } from '../lib/data'
import { loanSummary, balance } from '../lib/calc'
import { todayStr, money, showDate } from '../lib/dates'
import { Card, Tile, Field, Tabs, useResult, Pill, ReverseLink, ReasonDialog } from '../components'

function LumpLoan({ l }) {
  const res = useResult()
  const [amt, setAmt] = useState('')
  const [from, setFrom] = useState('bank')
  const [cont, setCont] = useState(String(l.contingent || ''))
  return (
    <div className="stack">
      <div className="tiles">
        <Tile label={l.lender} value={money(l.principal)} sub={`Repaid in one amount${l.lumpDue ? `, due ${showDate(l.lumpDue)}` : ''}`} />
        <Tile label="Repaid so far" value={money(l.repaid)} />
        <Tile label="Still owed" value={money(l.outstanding)} subClass={l.outstanding > 0 ? 'warnc' : 'ok'} sub={l.outstanding > 0 ? 'Outstanding' : 'Fully repaid'} />
      </div>
      <Card title="Repay or adjust">
        <div className="fgrid">
          <Field label="Repay amount" id={`lr-a${l.id}`}><input id={`lr-a${l.id}`} inputMode="decimal" placeholder={money(l.outstanding)} value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
          <Field label="Pay from" id={`lr-f${l.id}`}><select id={`lr-f${l.id}`} value={from} onChange={(e) => setFrom(e.target.value)}><option value="bank">Bank</option><option value="till">Shop till</option></select></Field>
          <div className="field"><label>&nbsp;</label><button className="btn primary" onClick={async () => { if (res(await actions.repayLoan({ loanId: l.id, amount: parseFloat(amt) || 0, from, date: todayStr() }), 'Repayment saved.')) setAmt('') }}>Save repayment</button></div>
          <Field label="Additional contingent draw (if any)" id={`lc-${l.id}`}><input id={`lc-${l.id}`} inputMode="decimal" value={cont} onChange={(e) => setCont(e.target.value)} /></Field>
          <div className="field"><label>&nbsp;</label><button className="btn" onClick={async () => res(await actions.setLoanContingent({ loanId: l.id, amount: parseFloat(cont) || 0 }), 'Saved.')}>Save contingent amount</button></div>
        </div>
      </Card>
    </div>
  )
}

function InstallmentLoan({ s, l }) {
  const res = useResult()
  const t = todayStr()
  const [from, setFrom] = useState('bank')
  const next = l.schedule.find((x) => !x.paid)
  return (
    <div className="stack">
      <div className="tiles">
        <Tile label={l.lender} value={money(l.principal)} sub={`${l.term} installments of ${money(l.installment)}`} />
        <Tile label="Paid so far" value={`${l.term - l.unpaid} of ${l.term}`} sub={`${money(l.repaid)} repaid`} />
        <Tile label="Remaining installments" value={money(l.outstanding)} sub={next ? `Next due ${showDate(next.due)}` : 'Fully repaid'} />
      </div>
      <Card title="Repayment schedule" right={<span className="row" style={{ gap: 8 }}>Pay from <select aria-label="Pay installments from" value={from} onChange={(e) => setFrom(e.target.value)}><option value="bank">Bank (holds {money(balance(s, 'bank'))})</option><option value="till">Shop till (holds {money(balance(s, 'till'))})</option></select></span>}>
        <div className="tw"><table><thead><tr><th>#</th><th>Due</th><th className="num">Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>{l.schedule.map((x) => (
            <tr key={x.n}><td>{x.n}</td><td>{showDate(x.due)}</td><td className="num">{money(x.amount)}</td>
              <td>{x.paid ? <Pill kind="ok">Paid{x.paidOn ? ` ${showDate(x.paidOn)}` : ''}</Pill> : x.status === 'OVERDUE' ? <Pill kind="bad">Overdue</Pill> : x.status === 'Due soon' ? <Pill kind="warn">Due soon</Pill> : <Pill kind="info">Upcoming</Pill>}</td>
              <td>{x.paid && x.movementId && <ReverseLink s={s} entry={s.movements.find((m) => m.id === x.movementId)} label="Undo" />}{!x.paid && x.n === next?.n && <button className="btn sm" onClick={async () => res(await actions.payInstallment({ loanId: l.id, n: x.n, from, date: t }), `Installment ${x.n} paid.`)}>Pay now</button>}</td></tr>
          ))}</tbody></table></div>
      </Card>
    </div>
  )
}

function AddLoan() {
  const res = useResult()
  const t = todayStr()
  const [kind, setKind] = useState('installment')
  const [f, setF] = useState({ lender: '', principal: '', installment: '', term: '', firstDue: '', paid: '0', dateReceived: '', receiveTo: '', lumpDue: '', contingent: '', repaidBefore: '' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const n = (x) => parseFloat(x) || 0
  const submit = async (e) => {
    e.preventDefault()
    const r = await actions.addLoan({ kind, lender: f.lender, principal: n(f.principal), installment: n(f.installment), term: parseInt(f.term, 10) || 0, firstDue: f.firstDue, paid: parseInt(f.paid, 10) || 0, dateReceived: f.dateReceived, receiveTo: f.receiveTo, lumpDue: f.lumpDue, contingent: n(f.contingent), repaidBefore: n(f.repaidBefore) })
    if (res(r, 'Loan saved.')) setF({ ...f, lender: '', principal: '', installment: '', term: '', firstDue: '', paid: '0', dateReceived: '', receiveTo: '', lumpDue: '', contingent: '', repaidBefore: '' })
  }
  return (
    <Card title="Add a loan" right="If the loan money is arriving now, choose where it was received. Leave it empty for a loan already running.">
      <form className="stack" onSubmit={submit}>
        <Tabs value={kind} onChange={setKind} options={[['installment', 'Monthly installments'], ['lump', 'One lump-sum repayment']]} />
        <div className="fgrid">
          <Field label="Lender" id="al-l"><input id="al-l" value={f.lender} onChange={(e) => set('lender', e.target.value)} /></Field>
          <Field label="Loan amount" id="al-p"><input id="al-p" inputMode="decimal" value={f.principal} onChange={(e) => set('principal', e.target.value)} /></Field>
          {kind === 'installment' ? <>
            <Field label="Monthly installment" id="al-i"><input id="al-i" inputMode="decimal" value={f.installment} onChange={(e) => set('installment', e.target.value)} /></Field>
            <Field label="Number of installments" id="al-t"><input id="al-t" inputMode="numeric" value={f.term} onChange={(e) => set('term', e.target.value)} /></Field>
            <Field label="First due date" id="al-f"><input id="al-f" type="date" value={f.firstDue} onChange={(e) => set('firstDue', e.target.value)} /></Field>
            <Field label="Installments already paid" id="al-a"><input id="al-a" inputMode="numeric" value={f.paid} onChange={(e) => set('paid', e.target.value)} /></Field>
          </> : <>
            <Field label="Repayment due date" id="al-u"><input id="al-u" type="date" value={f.lumpDue} onChange={(e) => set('lumpDue', e.target.value)} /></Field>
            <Field label="Already repaid before today" id="al-r"><input id="al-r" inputMode="decimal" value={f.repaidBefore} onChange={(e) => set('repaidBefore', e.target.value)} /></Field>
            <Field label="Additional contingent draw (if any)" id="al-c"><input id="al-c" inputMode="decimal" value={f.contingent} onChange={(e) => set('contingent', e.target.value)} /></Field>
          </>}
          <Field label="Date money was received" id="al-d"><input id="al-d" type="date" max={t} value={f.dateReceived} onChange={(e) => set('dateReceived', e.target.value)} /></Field>
          <Field label="Received into" id="al-to"><select id="al-to" value={f.receiveTo} onChange={(e) => set('receiveTo', e.target.value)}><option value="">Not recorded (already running)</option><option value="bank">Bank</option><option value="till">Shop till</option></select></Field>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" type="submit" disabled={!f.lender}>Save loan</button></div>
      </form>
    </Card>
  )
}

function LoanTools({ l }) {
  const res = useResult()
  const [mode, setMode] = useState('')   // '', 'edit', 'delete'
  const [f, setF] = useState({ lender: l.lender, installment: String(l.installment || ''), term: String(l.term || ''), firstDue: l.dues?.[0] || l.firstDue || '', lumpDue: l.lumpDue || '', contingent: String(l.contingent || ''), repaidBefore: String(l.repaidBefore || ''), reason: '' })
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const n = (x) => parseFloat(x) || 0
  const lump = l.kind === 'lump'
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.editLoan({ id: l.id, lender: f.lender, installment: n(f.installment), term: parseInt(f.term, 10) || 0, firstDue: f.firstDue, lumpDue: f.lumpDue, contingent: n(f.contingent), repaidBefore: n(f.repaidBefore), reason: f.reason })
    if (res(r, 'Loan updated.')) setMode('')
  }
  return (
    <div style={{ margin: '4px 0 18px' }}>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 18 }}>
        {mode !== 'edit' && <button type="button" className="btn sm" onClick={() => setMode('edit')}>Edit {l.lender}</button>}
        <button type="button" className="linkbtn danger" onClick={() => setMode('delete')}>Delete this loan</button>
      </div>
      {mode === 'edit' && (
        <Card title={`Edit the loan from ${l.lender}`} right="The loan amount and the date it was received cannot change. To change those, delete the loan and enter it again.">
          <form className="stack" onSubmit={save}>
            <div className="fgrid">
              <Field label="Lender" id={`le-l${l.id}`}><input id={`le-l${l.id}`} value={f.lender} onChange={(e) => set('lender', e.target.value)} /></Field>
              {lump ? <>
                <Field label="Repayment due date" id={`le-u${l.id}`}><input id={`le-u${l.id}`} type="date" value={f.lumpDue} onChange={(e) => set('lumpDue', e.target.value)} /></Field>
                <Field label="Repaid before using the system" id={`le-r${l.id}`}><input id={`le-r${l.id}`} inputMode="decimal" value={f.repaidBefore} onChange={(e) => set('repaidBefore', e.target.value)} /></Field>
              </> : <>
                <Field label="Monthly installment" id={`le-i${l.id}`}><input id={`le-i${l.id}`} inputMode="decimal" value={f.installment} onChange={(e) => set('installment', e.target.value)} /></Field>
                <Field label="Number of installments" id={`le-t${l.id}`}><input id={`le-t${l.id}`} inputMode="numeric" value={f.term} onChange={(e) => set('term', e.target.value)} /></Field>
                <Field label="First due date" id={`le-f${l.id}`}><input id={`le-f${l.id}`} type="date" value={f.firstDue} onChange={(e) => set('firstDue', e.target.value)} /></Field>
              </>}
              <Field label="Additional contingent draw (if any)" id={`le-c${l.id}`}><input id={`le-c${l.id}`} inputMode="decimal" value={f.contingent} onChange={(e) => set('contingent', e.target.value)} /></Field>
            </div>
            {!lump && <div className="muted small">Installments already paid keep the amount that was actually paid. The new installment applies to the ones still to come.</div>}
            <Field label="Why is this being changed? (kept in the Activity log)" id={`le-w${l.id}`}><input id={`le-w${l.id}`} value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="For example: terms renegotiated" /></Field>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setMode('')}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!f.lender.trim() || !f.reason.trim()}>Save changes</button>
            </div>
          </form>
        </Card>
      )}
      {mode === 'delete' && <ReasonDialog title={`Delete the loan from ${l.lender}?`} confirmLabel="Delete the loan"
        text={`${money(l.principal)}. Every repayment made on it goes back to the bank or till it came from, and the money received is taken back out. The loan disappears from the screens, and the Activity log keeps a record. It is refused if the loan money has already been spent and the bank or till no longer holds it.`}
        onConfirm={(reason) => actions.deleteLoan({ id: l.id, reason })} onClose={() => setMode('')} />}
    </div>
  )
}

export default function Loans({ s }) {
  const loans = loanSummary(s)
  return (
    <>
      <div className="topbar"><div><h1>Loans</h1><div className="muted">Loans taken, what is repaid, and what is still owed. Payments leave the bank or the till in one step.</div></div></div>
      {loans.map((l) => <div key={l.id}>{l.kind === 'lump' ? <LumpLoan l={l} /> : <InstallmentLoan s={s} l={l} />}<LoanTools l={l} /></div>)}
      <AddLoan />
    </>
  )
}