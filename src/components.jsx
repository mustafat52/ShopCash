import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { money, todayStr } from './lib/dates'
import { actions } from './lib/data'
import { downloadCsv } from './lib/export'

const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [t, setT] = useState(null)
  const timer = useRef()
  const show = useCallback((text, kind = 'ok') => {
    setT({ text, kind })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setT(null), 4200)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={`toast ${t.kind}`} role="status">{t.text}</div>}
    </ToastCtx.Provider>
  )
}

/** Runs a store action result through the toast. Returns true when it worked. */
export function useResult() {
  const toast = useToast()
  return (r, okText) => {
    if (r && r.error) { toast(r.error, 'err'); return false }
    if (okText) toast(okText, 'ok')
    return true
  }
}

export function Tile({ label, value, sub, kind = '', small, subClass = '', children }) {
  return (
    <div className={`tile ${kind} ${small ? 'sm' : ''}`}>
      <div className="lab">{label}</div>
      <div className="val">{value}</div>
      {sub && <div className={`sub ${subClass}`}>{sub}</div>}
      {children}
    </div>
  )
}

export function Card({ title, right, children, className = '', id }) {
  return (
    <section id={id} className={`card ${className}`}>
      {(title || right) && (
        <div className="head">
          {title && <h2>{title}</h2>}
          {right && <div className="muted">{right}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Field({ label, id, children, className = "" }) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  )
}

export function Pill({ kind = 'info', children }) {
  return <span className={`pill ${kind}`}>{children}</span>
}

export const statusKind = (s) => ({ Paid: 'ok', Overdue: 'bad', 'Due soon': 'warn', Upcoming: 'info' }[s] || 'info')
export const StatusPill = ({ status }) => <Pill kind={statusKind(status)}>{status}</Pill>

export const Money = ({ v, cls = '' }) => <span className={`num ${cls}`}>{money(v)}</span>

export function Empty({ children }) {
  return <div className="muted" style={{ padding: '14px 0' }}>{children}</div>
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="seg" role="tablist">
      {options.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  )
}

/** Label and figure pairs, like the summary blocks in the Excel. */
export function KV({ rows }) {
  return (
    <div className="kv" style={{ borderTop: 0, paddingTop: 0 }}>
      {rows.map(([k, v, cls], i) => (<Fragment key={i}><span className={k && /^\s/.test(k) ? 'muted' : ''}>{k}</span><b className={`num ${cls || ''}`}>{v}</b></Fragment>))}
    </div>
  )
}

/** Asks for a reason, then does something that cannot be undone quietly. Used for reversals and cancellations. */
export function ReasonDialog({ title, text, confirmLabel, onConfirm, onClose }) {
  const res = useResult()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const first = useRef(null)
  useEffect(() => {
    first.current?.focus()
    const k = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }   // closes only this box, not the page under it
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [])
  const go = async () => {
    setBusy(true)
    const r = await onConfirm(reason.trim())
    setBusy(false)
    if (res(r, 'Done.')) onClose()
  }
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="rd-title">
        <h2 id="rd-title">{title}</h2>
        <p>{text}</p>
        <div className="field"><label htmlFor="rd-r">Reason (kept in the Activity log)</label><input id="rd-r" ref={first} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: entered against the wrong customer" /></div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn" onClick={onClose}>Keep it</button>
          <button type="button" className="btn danger" disabled={!reason.trim() || busy} onClick={go}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

const NOT_REVERSIBLE = ['opening', 'adjust', 'loan_in', 'reversal']
const EDITABLE = ['receipt', 'payment', 'expense', 'take', 'deposit', 'return', 'spend', 'withdraw', 'bank_in', 'bank_out', 'loan']
/** Owners may change or delete anything. The accountant may change or delete a customer payment entered today. */
function canTouch(s, entry) {
  if (!entry) return false
  if (s.user?.role === 'owner') return true
  return s.user?.role === 'accountant' && entry.kind === 'receipt' && entry.from === 'customer' && entry.date === todayStr()
}
/** A small "Delete" link for a row that stands for one money entry. Nothing is erased: an opposite entry cancels it and the Activity log keeps the record. */
export function ReverseLink({ s, entry, label = 'Delete' }) {
  const [open, setOpen] = useState(false)
  if (!canTouch(s, entry) || NOT_REVERSIBLE.includes(entry.kind)) return null
  return (
    <>
      <button type="button" className="linkbtn danger" onClick={() => setOpen(true)}>{label}</button>
      {open && <ReasonDialog title={label === 'Undo' ? 'Undo this payment?' : 'Delete this entry?'} confirmLabel={label === 'Undo' ? 'Undo payment' : 'Delete entry'}
        text={`${shortDay(entry.date)}: ${entry.note || entry.kind}, ${money(entry.amount)}. It is removed from the books and the money goes back where it came from. Any invoice or bill it settled is open again. The Activity log keeps a record. If its day was closed, an owner must reopen the day first.`}
        onConfirm={(reason) => actions.reverseEntry({ id: entry.id, reason })} onClose={() => setOpen(false)} />}
    </>
  )
}
const ACCT_NAME = { till: 'Shop till (cash)', bank: 'Bank', ownerA: 'Yusuf, carried cash', ownerB: 'Hunaid, carried cash' }
/** Edit one money entry: date, amount, details, category, where the money came from or went to. */
export function EditEntryLink({ s, entry }) {
  const [open, setOpen] = useState(false)
  if (!canTouch(s, entry) || !EDITABLE.includes(entry.kind)) return null
  return (<>
    <button type="button" className="linkbtn" onClick={() => setOpen(true)}>Edit</button>
    {open && <EditEntryDialog s={s} entry={entry} onClose={() => setOpen(false)} />}
  </>)
}
function EditEntryDialog({ s, entry, onClose }) {
  const res = useResult()
  const owner = s.user?.role === 'owner'
  const e0 = entry
  const money0 = e0.amount
  const accountKey = e0.kind === 'receipt' ? 'to' : (e0.kind === 'expense' || e0.kind === 'payment') ? 'from' : null
  const accounts = e0.kind === 'receipt' ? ['till', 'bank'] : ['till', 'bank', 'ownerA', 'ownerB']
  const multi = (e0.alloc || []).length > 1
  const amountLocked = e0.kind === 'loan' || multi
  const [f, setF] = useState({ date: e0.date, amount: String(money0), note: e0.note || '', category: e0.category || 'Indirect', account: accountKey ? e0[accountKey] : '', method: e0.method || 'Transfer', reason: '' })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const amount = parseFloat(f.amount) || 0
  const hasCat = e0.kind === 'expense' || e0.kind === 'spend'
  const bankSide = (accountKey ? f.account : '') === 'bank' || (!accountKey && (e0.from === 'bank' || e0.to === 'bank'))
  const ok = amount > 0 && f.date && f.reason.trim() && !busy
  const save = async (ev) => {
    ev.preventDefault(); setBusy(true)
    const r = await actions.editEntry({ id: e0.id, date: f.date, amount, note: f.note, category: hasCat ? f.category : null, account: accountKey ? f.account : null, method: bankSide ? f.method : null, reason: f.reason })
    setBusy(false)
    if (res(r, 'Entry updated.')) onClose()
  }
  return (
    <div className="modal-back" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) onClose() }}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="ee-title" onSubmit={save}>
        <h2 id="ee-title">Edit this entry</h2>
        <p className="muted small">Was: {shortDay(e0.date)}, {e0.note || e0.kind}, {money(money0)}. If the day was closed, an owner must reopen it first.</p>
        <div className="fgrid">
          <Field label="Date" id="ee-d"><input id="ee-d" type="date" max={todayStr()} value={f.date} disabled={!owner} onChange={(ev) => set('date', ev.target.value)} /></Field>
          <Field label="Amount (AED)" id="ee-a"><input id="ee-a" inputMode="decimal" value={f.amount} disabled={amountLocked} onChange={(ev) => set('amount', ev.target.value)} /></Field>
          {accountKey && <Field label={accountKey === 'to' ? 'Received into' : 'Paid from'} id="ee-f"><select id="ee-f" value={f.account} onChange={(ev) => set('account', ev.target.value)}>{accounts.map((a) => <option key={a} value={a}>{ACCT_NAME[a]}</option>)}</select></Field>}
          {hasCat && <Field label="Category" id="ee-c"><select id="ee-c" value={f.category} onChange={(ev) => set('category', ev.target.value)}>{['Direct', 'Indirect', 'Miscellaneous', 'Daily'].map((c) => <option key={c}>{c}</option>)}</select></Field>}
          {bankSide && <Field label="Bank method" id="ee-m"><select id="ee-m" value={f.method} onChange={(ev) => set('method', ev.target.value)}><option>Transfer</option><option>Cheque</option>{e0.kind === 'receipt' && <option>POS</option>}</select></Field>}
        </div>
        <Field label="Details" id="ee-n"><input id="ee-n" value={f.note} onChange={(ev) => set('note', ev.target.value)} /></Field>
        {multi && <div className="callout"><span>This payment settled several {e0.alloc[0].type === 'bill' ? 'bills' : 'invoices'}, so its amount is fixed. To change the amount, delete it and enter it again.</span></div>}
        {e0.kind === 'loan' && <div className="callout"><span>A loan repayment's amount follows the loan. Use the loan's own Edit button, or delete the repayment and enter it again.</span></div>}
        <Field label="Why is this being changed? (kept in the Activity log)" id="ee-w"><input id="ee-w" value={f.reason} placeholder="For example: wrong amount typed" onChange={(ev) => set('reason', ev.target.value)} /></Field>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!ok}>Save changes</button>
        </div>
      </form>
    </div>
  )
}
/** Edit and Delete side by side. */
export function EntryActions({ s, entry }) {
  return <span className="row" style={{ gap: 12, justifyContent: 'flex-end' }}><EditEntryLink s={s} entry={entry} /><ReverseLink s={s} entry={entry} /></span>
}
const shortDay = (d) => { const t = new Date(d + 'T00:00:00'); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) }

/** Downloads the rows on screen as a CSV file that opens in Excel. */
export function ExportButton({ name, columns, rows, label = 'Export to Excel' }) {
  return <button type="button" className="btn sm" data-noprint onClick={() => downloadCsv(name, columns, rows)} disabled={!rows.length}>{label}</button>
}