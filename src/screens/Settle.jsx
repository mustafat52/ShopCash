import { useEffect, useMemo, useState } from 'react'
import { todayStr, money, shortDate, round2 } from '../lib/dates'
import { Field, StatusPill } from '../components'
import { exactName, similarNames, normName } from '../lib/names'
import { PartyName } from '../party'

/** Money in or out against a person's open invoices or bills. The owner picks the person (or types a number), sees everything
 *  that is owed, and chooses which items this payment settles. kind: 'customer' | 'supplier'. */
export function Settle({ s, kind, items, names, children, extra, onSave, limit, limitLabel, saving, note, history = true, lockParty = false, initialParty = '', profileHref, onPickParty, onParty, beforeAmount, blocked = false, blockedText = '', saveLabel = 'Save payment' }) {
  const cust = kind === 'customer'
  const word = cust ? 'invoice' : 'bill'
  const [f, setF] = useState({ party: initialParty, no: '', date: todayStr(), amount: '' })
  const [lines, setLines] = useState(null)               // null = follow "oldest first" automatically
  const open = useMemo(() => items.filter((i) => i.balance > 0.005).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id)), [items])
  const party = exactName(f.party, names) || ''
  useEffect(() => { if (onParty) onParty(party) }, [party])  // eslint-disable-line
  const mine = party ? open.filter((i) => normName(i.party) === normName(party)) : []
  const owes = round2(mine.reduce((a, i) => a + i.balance, 0))
  const typedNo = f.no.trim()
  const noHit = typedNo ? open.find((i) => i.no === typedNo) : null
  const amt = parseFloat(f.amount) || 0

  const oldestFirst = (total) => {
    let left = total; const out = {}
    for (const i of mine) { if (left <= 0.005) break; const u = Math.min(left, i.balance); out[i.id] = round2(u); left = round2(left - u) }
    return out
  }
  const alloc = lines || oldestFirst(amt)
  const allocated = round2(Object.values(alloc).reduce((a, v) => a + (parseFloat(v) || 0), 0))
  const tooMuch = amt > owes + 0.005
  const overLine = mine.some((i) => (parseFloat(alloc[i.id]) || 0) > i.balance + 0.005)
  const overSource = limit != null && amt > limit + 0.005

  const pickParty = (v) => { setF({ ...f, party: v, no: '', amount: '' }); setLines(null) }
  const pickNo = (v) => {
    const hit = open.find((i) => i.no === v.trim())
    if (hit) { setF({ ...f, no: v, party: hit.party, amount: String(hit.balance) }); setLines({ [hit.id]: hit.balance }) }
    else setF({ ...f, no: v })
  }
  const editLine = (id, v) => {
    const next = { ...(lines || Object.fromEntries(mine.map((i) => [i.id, alloc[i.id] ?? '']))), [id]: v }
    setLines(next)
    setF((p) => ({ ...p, amount: String(round2(Object.values(next).reduce((a, x) => a + (parseFloat(x) || 0), 0)) || '') }))
  }
  const setAmount = (v) => { setF({ ...f, amount: v }); setLines(null) }

  // The full story with this person: what was billed and what was paid, with a running balance.
  const ledger = useMemo(() => {
    if (!party) return []
    const ids = new Map(items.filter((i) => normName(i.party) === normName(party)).map((i) => [i.id, i]))
    const rows = []
    for (const i of ids.values()) {
      rows.push({ k: i.id, d: i.date, o: 0, text: `${cust ? 'Invoice' : 'Bill'} ${i.no}`, plus: i.amount, minus: 0 })
      if (i.discount) rows.push({ d: i.discountDate || i.date, o: 1, text: `Discount on ${i.no}`, plus: 0, minus: i.discount })
    }
    for (const m of (s.movements || [])) {
      const a = (m.alloc || []).filter((x) => x.type === (cust ? 'invoice' : 'bill') && ids.has(x.id)).reduce((t, x) => t + x.amount, 0)
      if (a > 0) rows.push({ d: m.date, o: 2, text: `${cust ? 'Received' : 'Paid'}${m.method ? ' by ' + m.method : ''}: ${m.note || ''}`, plus: 0, minus: round2(a) })
    }
    rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o - b.o || (a.k || 0) - (b.k || 0)))
    let run = 0
    return rows.map((r) => { run = round2(run + r.plus - r.minus); return { ...r, run } })
  }, [party, items, s.movements])


  const near = f.party.trim() && !party ? similarNames(f.party, names) : []
  const ready = party && amt > 0 && !tooMuch && !overLine && !overSource && !blocked && Math.abs(allocated - amt) < 0.005

  const submit = async (e) => {
    e.preventDefault()
    if (!ready) return
    const sent = mine.map((i) => ({ id: i.id, amount: parseFloat(alloc[i.id]) || 0 })).filter((x) => x.amount > 0)
    const ok = await onSave({ date: f.date, party, lines: sent, amount: amt, count: sent.length })
    if (ok) { setF({ ...f, party: lockParty ? f.party : '', no: '', amount: '' }); setLines(null) }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="fgrid">
        {!lockParty && <Field label={cust ? 'Customer name' : 'Supplier name'} id="st-p">
          <input id="st-p" list="st-names" autoComplete="off" placeholder="Type or pick a name" value={f.party}
            onChange={(e) => { const v = e.target.value, hit = exactName(v, names); pickParty(v); if (onPickParty && hit && Math.abs(v.length - f.party.length) > 1) onPickParty(hit) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && onPickParty && exactName(f.party, names)) { e.preventDefault(); onPickParty(exactName(f.party, names)) } }} />
          <datalist id="st-names">{names.map((n) => { const o = round2(open.filter((i) => normName(i.party) === normName(n)).reduce((a, i) => a + i.balance, 0)); return <option key={n} value={n}>{o > 0 ? `${cust ? 'owes' : 'we owe'} ${money(o)}` : 'nothing pending'}</option> })}</datalist>
        </Field>}
        {!lockParty && <Field label={`Or ${word} no.`} id="st-n">
          <input id="st-n" list="st-nos" autoComplete="off" placeholder={`Type a ${word} number`} value={f.no} onChange={(e) => pickNo(e.target.value)} />
          <datalist id="st-nos">{open.map((i) => <option key={i.id} value={i.no}>{`${i.party}, ${cust ? 'owes' : 'we owe'} ${money(i.balance)}, due ${shortDate(i.due)}`}</option>)}</datalist>
        </Field>}
        <Field label="Date" id="st-d"><input id="st-d" type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        {children}
      </div>

      {typedNo && !noHit && <div className="callout warn"><span>No open {word} has the number <b>{typedNo}</b>. It may be paid already, or the number is different.</span></div>}
      {f.party.trim() && !party && (
        <div className="callout warn"><span>No {cust ? 'customer' : 'supplier'} called <b>{f.party.trim()}</b>.{near.length ? ' Did you mean ' : ''}{near.map((n, i) => <span key={n}>{i ? ', ' : ''}<button type="button" className="linkbtn" onClick={() => pickParty(n)}>{n}</button></span>)}{near.length ? '?' : ''}</span></div>
      )}

      {party && (
        <>
          <div className="invcard">
            <div><span className="muted small">{cust ? 'Customer' : 'Supplier'}</span><b><PartyName kind={kind} name={party} /></b></div>
            <div><span className="muted small">Open {word}s</span><b>{mine.length}</b></div>
            <div><span className="muted small">{cust ? 'Total owed to us' : 'Total we owe'}</span><b className={owes > 0 ? 'warnc' : ''}>{money(owes)}</b></div>
            {profileHref && !lockParty && <a className="btn sm" href={profileHref(party)}>Open {party}'s full page</a>}
            {extra}
          </div>
          {mine.length === 0 ? <div className="callout good"><span>{party} has nothing pending. {cust ? 'Nothing is owed.' : 'Everything is paid.'}</span></div> : (
            <>
              {beforeAmount}
              <div className="fgrid">
                <Field label={cust ? 'Amount received (AED)' : 'Amount paid (AED)'} id="st-a"><input id="st-a" inputMode="decimal" placeholder={`Up to ${money(owes)}`} value={f.amount} onChange={(e) => setAmount(e.target.value)} /></Field>
                <div className="field"><label>&nbsp;</label><span className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn" onClick={() => setAmount(String(owes))}>Settle everything</button>
                  <button type="button" className="btn" onClick={() => setLines(null)} title="Give the amount to the oldest items first">Oldest first</button>
                </span></div>
              </div>
              <div className="muted small">Choose which {word}s this settles. Type an amount against any line, or enter the total above and it fills oldest first.</div>
              <div className="tw"><table className="stack-tbl">
                <thead><tr><th>{cust ? 'Invoice' : 'Bill'}</th><th>Date</th><th>Due</th><th>Status</th><th className="num">Amount</th><th className="num">Balance</th><th className="num">{cust ? 'Receive now' : 'Pay now'}</th><th className="num">Balance after</th></tr></thead>
                <tbody>{[...mine].sort((a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true }) || a.id - b.id).map((i) => {
                  const v = parseFloat(alloc[i.id]) || 0
                  return (
                    <tr key={i.id}><td data-label={cust ? 'Invoice' : 'Bill'}>{i.no}</td><td data-label="Date">{shortDate(i.date)}</td><td data-label="Due">{shortDate(i.due)}</td><td data-label="Status"><StatusPill status={i.status} /></td>
                      <td className="num" data-label="Amount">{money(i.amount)}</td><td className="num" data-label="Balance">{money(i.balance)}</td>
                      <td className="num" data-label={cust ? 'Receive now' : 'Pay now'}><input style={{ width: 110, textAlign: 'right' }} inputMode="decimal" aria-label={`${cust ? 'Receive' : 'Pay'} for ${word} ${i.no}`} value={alloc[i.id] ?? ''} onChange={(e) => editLine(i.id, e.target.value)} /></td>
                      <td className="num" data-label="Balance after">{money(round2(i.balance - v))}</td></tr>
                  )
                })}<tr className="total"><td colSpan={5} className="lbl">Total</td><td className="num" data-label="Balance">{money(owes)}</td><td className="num" data-label={cust ? 'Receive now' : 'Pay now'}>{money(allocated)}</td><td className="num" data-label="Balance after">{money(round2(owes - allocated))}</td></tr></tbody>
              </table></div>
              {tooMuch && <div className="callout bad"><span>{money(amt)} is more than the {money(owes)} that is owed.</span></div>}
              {overLine && !tooMuch && <div className="callout bad"><span>One line is more than that {word}'s balance.</span></div>}
              {blocked && blockedText && <div className="callout"><span>{blockedText}</span></div>}
              {overSource && <div className="callout bad"><span>{limitLabel} only holds {money(limit)}. Lower the amount or pay from somewhere else.</span></div>}
              {saving}
              {typeof note === 'function' ? note(amt) : note}
            </>
          )}
          {history && <details className="history">
            <summary>Full history with {party} ({ledger.length} entries)</summary>
            {ledger.length ? (
              <div className="tw"><table className="stack-tbl">
                <thead><tr><th>Date</th><th>What</th><th className="num">{cust ? 'Billed' : 'Billed to us'}</th><th className="num">{cust ? 'Received' : 'Paid'}</th><th className="num">Balance</th></tr></thead>
                <tbody>{ledger.map((r, k) => <tr key={k}><td data-label="Date">{shortDate(r.d)}</td><td data-label="What">{r.text}</td><td className="num" data-label={cust ? 'Billed' : 'Billed to us'}>{r.plus ? money(r.plus) : '-'}</td><td className="num" data-label={cust ? 'Received' : 'Paid'}>{r.minus ? money(r.minus) : '-'}</td><td className="num" data-label="Balance">{money(r.run)}</td></tr>)}</tbody>
              </table></div>
            ) : <div className="muted">No history yet.</div>}
          </details>}
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primary" type="submit" disabled={!ready}>{saveLabel}</button>
      </div>
    </form>
  )
}