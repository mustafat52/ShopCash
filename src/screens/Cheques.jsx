import { useMemo, useState, useEffect } from 'react'
import { actions } from '../lib/data'
import { billsView } from '../lib/calc'
import { todayStr, addDays, money, round2, shortDate } from '../lib/dates'
import { Card, Field, Empty, useResult, ReasonDialog } from '../components'
import { exactName, normName, uniqueNames } from '../lib/names'
import { PartyName } from '../party'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthLabel = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`
const onPending = (b) => !!b.cheque && !b.cheque.clearedOn

/** Issue one post-dated cheque for whole bills: pick a month and every open bill of that month is ticked. */
export function ChequeForm({ s, supplier = '', names = [], fixedIds = null, onDone }) {
  const res = useResult()
  const [party, setParty] = useState(supplier)
  const [month, setMonth] = useState('')
  const [picked, setPicked] = useState(() => new Set(fixedIds || []))
  const [f, setF] = useState({ no: '', date: '', note: '' })
  const all = useMemo(() => billsView(s), [s])
  const canon = exactName(party, names.length ? names : uniqueNames(all.map((b) => b.supplier)))
  const mine = useMemo(() => (canon ? all.filter((b) => normName(b.supplier) === normName(canon) && b.balance > 0.005).sort((a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true }) || a.id - b.id) : []), [all, canon])
  const free = mine.filter((b) => !onPending(b))
  const months = useMemo(() => {
    const m = new Map()
    for (const b of free) { const k = b.date.slice(0, 7); const r = m.get(k) || { k, n: 0, v: 0 }; r.n++; r.v = round2(r.v + b.balance); m.set(k, r) }
    return [...m.values()].sort((a, b) => (a.k < b.k ? -1 : 1))
  }, [free])
  useEffect(() => { if (!fixedIds) { setMonth(''); setPicked(new Set()) } }, [canon])   // eslint-disable-line
  const pickMonth = (k) => { setMonth(k); setPicked(new Set(k ? free.filter((b) => b.date.slice(0, 7) === k).map((b) => b.id) : [])) }
  const toggle = (id) => { setMonth(''); setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n }) }
  const chosen = free.filter((b) => picked.has(b.id))
  const total = round2(chosen.reduce((a, b) => a + b.balance, 0))
  const ok = canon && chosen.length > 0 && f.no.trim() && f.date
  const save = async (e) => {
    e.preventDefault()
    const r = await actions.issueCheque({ supplier: canon, ids: chosen.map((b) => b.id), no: f.no.trim(), date: f.date, note: f.note })
    if (res(r, `Cheque ${f.no.trim()} for ${money(total)} dated ${shortDate(f.date)} recorded against bill${chosen.length === 1 ? '' : 's'} ${chosen.map((b) => b.no).join(', ')}.`)) {
      setF({ no: '', date: '', note: '' }); setMonth(''); setPicked(new Set(fixedIds || [])); onDone && onDone()
    }
  }
  return (
    <form className="stack" onSubmit={save}>
      <div className="fgrid">
        {!supplier && !fixedIds && (
          <Field label="Supplier name" id="ch-s"><input id="ch-s" list="ch-names" autoComplete="off" placeholder="Type or pick a name" value={party} onChange={(e) => setParty(e.target.value)} />
            <datalist id="ch-names">{(names.length ? names : uniqueNames(all.map((b) => b.supplier))).map((n) => <option key={n} value={n} />)}</datalist></Field>
        )}
        {!fixedIds && (
          <Field label="Issue the cheque for a month" id="ch-m" className="span2">
            <select id="ch-m" value={month} disabled={!canon || !months.length} onChange={(e) => pickMonth(e.target.value)}>
              <option value="">{!canon ? 'Pick the supplier first' : months.length ? 'Choose a month, or tick bills below' : 'No open bills without a cheque'}</option>
              {months.map((m) => <option key={m.k} value={m.k}>{monthLabel(m.k)} · {m.n} bill{m.n === 1 ? '' : 's'} · {money(m.v)}</option>)}
            </select>
          </Field>
        )}
        {f.date && f.date <= todayStr() && <div className="callout" style={{ gridColumn: '1 / -1' }}><span>This date has already passed, so the cheque is recorded as issued earlier. Its bills fall due on that date. When you confirm it was cashed, press "Mark as cleared" on it.</span></div>}
        <Field label="Cheque no." id="ch-n"><input id="ch-n" autoComplete="off" value={f.no} onChange={(e) => setF({ ...f, no: e.target.value })} /></Field>
        <Field label="Cheque date" id="ch-d"><input id="ch-d" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Remarks" id="ch-r"><input id="ch-r" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Optional" /></Field>
      </div>
      {canon && mine.length > 0 && (
        <div className="tw dr-scroll"><table className="dr-tbl">
          <thead><tr><th style={{ width: 34 }}></th><th>Bill</th><th>Bill date</th><th>Due</th><th className="num">Balance</th></tr></thead>
          <tbody>{mine.map((b) => (
            <tr key={b.id} className={onPending(b) ? 'muted' : ''}>
              <td><input type="checkbox" aria-label={`Include bill ${b.no}`} disabled={onPending(b) || !!fixedIds} checked={picked.has(b.id)} onChange={() => toggle(b.id)} /></td>
              <td>{b.no}{onPending(b) && <div className="small">Already on cheque {b.cheque.no}</div>}</td><td>{shortDate(b.date)}</td><td>{shortDate(b.due)}</td><td className="num">{money(b.balance)}</td>
            </tr>))}</tbody>
          <tfoot><tr><td></td><td colSpan={3}><b>Cheque total, {chosen.length} bill{chosen.length === 1 ? '' : 's'}</b></td><td className="num"><b>{money(total)}</b></td></tr></tfoot>
        </table></div>
      )}
      <div className="callout"><span>A cheque always covers whole bills, never part of one. No money leaves today: the cheque date becomes the due date of these bills, and when the cheque is cashed, press "Mark as cleared" to pay them all from the bank.</span></div>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button type="submit" className="btn primary" disabled={!ok}>Save cheque{total ? ` for ${money(total)}` : ''}</button></div>
    </form>
  )
}

/** Cheques that are written, waiting or cashed, with the buttons to clear or cancel them. */
export function ChequesCard({ s, supplier = '' }) {
  const res = useResult()
  const [clearing, setClearing] = useState(null)
  const [cancel, setCancel] = useState(null)
  const [edit, setEdit] = useState(null)
  const bills = useMemo(() => billsView(s), [s])
  const rows = (s.cheques || []).filter((c) => !supplier || normName(c.supplier) === normName(supplier))
    .sort((a, b) => (!!a.clearedOn - !!b.clearedOn) || (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  if (!rows.length) return null
  const t = todayStr()
  return (
    <Card title="Cheques issued" right={`${rows.filter((c) => !c.clearedOn).length} waiting to clear`}>
      <div className="tw"><table className="dr-tbl">
        <thead><tr><th>Cheque</th>{!supplier && <th>Supplier</th>}<th>Date</th><th>Bills</th><th>Remarks</th><th className="num">Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{rows.map((c) => {
          const nos = bills.filter((b) => b.chequeId === c.id).map((b) => b.no)
          return (
            <tr key={c.id}>
              <td><b>{c.no}</b></td>{!supplier && <td><PartyName kind="supplier" name={c.supplier} /></td>}<td>{shortDate(c.date)}</td><td>{nos.join(', ')}</td><td className="muted">{c.note}</td>
              <td className="num"><b>{money(c.amount)}</b></td>
              <td>{c.clearedOn ? <span className="ok">Cleared {shortDate(c.clearedOn)}</span> : c.date > t ? <span className="warnc">Waiting, clears {shortDate(c.date)}</span> : <span className="bad">Due, not marked as cleared</span>}</td>
              <td className="num">{!c.clearedOn && <>
                <button type="button" className="btn sm" disabled={c.date > t} title={c.date > t ? 'The cheque date has not come yet' : ''} onClick={() => setClearing({ c, date: c.date <= t ? c.date : t })}>Mark as cleared</button>{' '}
                <button type="button" className="linkbtn" onClick={() => setEdit({ c, no: c.no, date: c.date, note: c.note || '', reason: '' })}>Edit</button>
                <button type="button" className="linkbtn danger" onClick={() => setCancel(c)}>Delete</button></>}</td>
            </tr>)
        })}</tbody>
      </table></div>
      {clearing && (
        <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setClearing(null) }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cc-title">
            <h2 id="cc-title">Cheque {clearing.c.no} cleared?</h2>
            <p>{money(clearing.c.amount)} to <PartyName kind="supplier" name={clearing.c.supplier} />. Every bill on this cheque is settled in full.</p>
            <div className="stack" style={{ margin: '4px 0 10px' }}>
              <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}><input type="radio" name="cc-bank" checked={clearing.bank !== false} onChange={() => setClearing({ ...clearing, bank: true })} /><span><b>Take it out of the bank balance now.</b><br /><span className="muted small">Choose this when the cheque is being cashed now, or was cashed after the bank balance was entered in Setup.</span></span></label>
              <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}><input type="radio" name="cc-bank" checked={clearing.bank === false} onChange={() => setClearing({ ...clearing, bank: false })} /><span><b>It was cashed earlier and the bank balance already reflects it.</b><br /><span className="muted small">The bills are settled and recorded as an earlier payment. The bank balance does not change.</span></span></label>
            </div>
            <Field label="Date it cleared" id="cc-d"><input id="cc-d" type="date" max={t} value={clearing.date} onChange={(e) => setClearing({ ...clearing, date: e.target.value })} /></Field>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setClearing(null)}>Not yet</button>
              <button type="button" className="btn primary" disabled={!clearing.date} onClick={async () => { const r = await actions.clearCheque({ id: clearing.c.id, date: clearing.date, bank: clearing.bank !== false }); if (res(r, clearing.bank === false ? `Cheque ${clearing.c.no} recorded as cashed earlier. The bank balance did not change.` : `Cheque ${clearing.c.no} cleared. ${money(clearing.c.amount)} paid from the bank.`)) setClearing(null) }}>Yes, it cleared</button>
            </div>
          </div>
        </div>
      )}
      {edit && (
        <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) setEdit(null) }}>
          <form className="modal" role="dialog" aria-modal="true" aria-labelledby="ce-title" onSubmit={async (e) => { e.preventDefault(); const r = await actions.editCheque({ id: edit.c.id, no: edit.no, date: edit.date, note: edit.note, reason: edit.reason }); if (res(r, `Cheque ${edit.no} updated.`)) setEdit(null) }}>
            <h2 id="ce-title">Edit cheque {edit.c.no}</h2>
            <p className="muted small">{money(edit.c.amount)} to <PartyName kind="supplier" name={edit.c.supplier} />. The bills on it follow the new date. The bills on a cheque cannot be changed: delete the cheque and issue it again for that.</p>
            <div className="fgrid">
              <Field label="Cheque number" id="ce-n"><input id="ce-n" value={edit.no} onChange={(e) => setEdit({ ...edit, no: e.target.value })} /></Field>
              <Field label="Cheque date" id="ce-d"><input id="ce-d" type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
            </div>
            <Field label="Remarks" id="ce-r"><input id="ce-r" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
            <Field label="Why is this being changed? (kept in the Activity log)" id="ce-w"><input id="ce-w" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></Field>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={!edit.no.trim() || !edit.date || !edit.reason.trim()}>Save changes</button>
            </div>
          </form>
        </div>
      )}
      {cancel && <ReasonDialog title={`Delete cheque ${cancel.no}?`} text="The bills go back to their normal due dates and can be put on another cheque." confirmLabel="Delete the cheque" onConfirm={(reason) => actions.cancelCheque({ id: cancel.id, reason })} onClose={() => setCancel(null)} />}
    </Card>
  )
}

export function ChequeTag({ b }) {
  if (!b.cheque && b.pdcDate && b.balance > 0.005) return <div className="muted small">{b.chequeNo ? `Cheque ${b.chequeNo} dated ${shortDate(b.pdcDate)}` : `PDC dated ${shortDate(b.pdcDate)}`}</div>
  if (!b.cheque) return null
  return <div className="muted small">{b.cheque.clearedOn ? `Cheque ${b.cheque.no}, cleared` : `Cheque ${b.cheque.no} dated ${shortDate(b.cheque.date)}`}</div>
}