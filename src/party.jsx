import { createContext, useContext, useId, useState } from 'react'
import { actions } from './lib/data'
import { Field, useResult } from './components'
import { isUnnamed } from './lib/export'
import { normName } from './lib/names'

/** Customer/supplier profiles. A party is still just a name on invoices/bills/cheques;
 *  this context lets any displayed name open that party's profile (PartyProfile.jsx).
 *  It is only mounted for owners, so names stay plain text for the accountant. */
const PartyCtx = createContext(null)
export const useParty = () => useContext(PartyCtx)

export function PartyProvider({ canEdit = true, children }) {
  const [party, setParty] = useState(null)   // { kind: 'customer' | 'supplier', name }
  const open = (kind, name) => {
    if (name && String(name).trim() && !(kind === 'customer' && isUnnamed(name))) setParty({ kind, name: String(name).trim() })
  }
  return <PartyCtx.Provider value={{ party, open, close: () => setParty(null), setParty, canEdit }}>{children}</PartyCtx.Provider>
}

/** A displayed customer/supplier name that opens the profile. Blank and "Cash customer"
 *  names, and names shown where no provider is mounted (the accountant), stay plain text. */
export function PartyName({ kind, name, children }) {
  const ctx = useParty()
  const label = children ?? name
  if (!ctx || !name || !String(name).trim() || (kind === 'customer' && isUnnamed(name))) return <>{label}</>
  return (
    <button type="button" className="linkbtn party-name" aria-label={`Open ${kind} profile of ${name}`}
      onClick={(e) => { e.stopPropagation(); ctx.open(kind, name) }}>{label}</button>
  )
}

/** Saved contact details for a party (phone, email, extra), or blanks if none were added yet. */
export const partyDetails = (s, kind, name) =>
  (s.parties || []).find((p) => p.kind === kind && normName(p.name) === normName(name)) || { phone: '', email: '', extra: '' }

/** The party's details with an Edit option: name, phone number, email ID and one extra
 *  free-text field. Renaming updates every invoice/bill/cheque of theirs (server side),
 *  so their history stays attached under the new name. */
export function PartyDetails({ s, kind, name, onRenamed }) {
  const ctx = useParty()
  const res = useResult()
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const d = partyDetails(s, kind, name)
  const [editing, setEditing] = useState(false)
  const [f, setF] = useState({ name: '', phone: '', email: '', extra: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const startEdit = () => { setF({ name, phone: d.phone || '', email: d.email || '', extra: d.extra || '' }); setErr(''); setEditing(true) }

  const save = async (e) => {
    e.preventDefault()
    const newName = f.name.trim().replace(/\s+/g, ' ')
    if (!newName) { setErr('Enter a name.'); return }
    if (kind === 'customer' && isUnnamed(newName)) { setErr('That name is used for sales with no customer name. Enter the customer\'s real name.'); return }
    const email = f.email.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setErr('That email ID does not look complete. Check it, or leave it blank.'); return }
    setBusy(true)
    const r = await actions.updateParty({ kind, oldName: name, name: newName, phone: f.phone.trim(), email, extra: f.extra.trim() })
    setBusy(false)
    if (r && r.error) { setErr(r.error); res(r); return }
    res(r, 'Details saved.')
    setEditing(false)
    if (newName !== name) onRenamed?.(newName)
  }

  if (editing) {
    return (
      <form className="stack" onSubmit={save} style={{ margin: 0 }}>
        <div className="fgrid">
          <Field label="Name" id={`pd-n${uid}`}><input id={`pd-n${uid}`} autoComplete="off" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Phone number" id={`pd-p${uid}`}><input id={`pd-p${uid}`} type="tel" autoComplete="off" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email ID" id={`pd-e${uid}`}><input id={`pd-e${uid}`} type="email" autoComplete="off" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Extra" id={`pd-x${uid}`}><input id={`pd-x${uid}`} autoComplete="off" value={f.extra} onChange={(e) => set('extra', e.target.value)} /></Field>
        </div>
        {err && <div className="callout bad" role="alert"><span>{err}</span></div>}
        <div className="muted small">Changing the name changes it on all their {kind === 'customer' ? 'invoices' : 'bills and cheques'} too, so their history stays together.</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || !f.name.trim()}>Save details</button>
        </div>
      </form>
    )
  }

  const cell = (label, value, href) => (
    <div><span className="muted small">{label}</span>
      {value ? (href ? <a className="party-val" href={href}>{value}</a> : <span className="party-val">{value}</span>) : <span className="party-val muted">Not added</span>}
    </div>
  )
  return (
    <div className="row between" style={{ alignItems: 'flex-start' }}>
      <div className="party-grid grow">
        {cell('Phone number', d.phone, d.phone ? `tel:${d.phone.replace(/[^+\d]/g, '')}` : null)}
        {cell('Email ID', d.email, d.email ? `mailto:${d.email}` : null)}
        {cell('Extra', d.extra)}
      </div>
      {ctx?.canEdit && <button type="button" className="btn sm" onClick={startEdit}>Edit details</button>}
    </div>
  )
}
