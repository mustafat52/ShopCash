import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { money } from './lib/dates'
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
/** A small "Reverse" link for a row that stands for one money entry. Owners only; hidden for entries that cannot be reversed. */
export function ReverseLink({ s, entry, label = 'Reverse' }) {
  const [open, setOpen] = useState(false)
  if (s.user?.role !== 'owner' || !entry || NOT_REVERSIBLE.includes(entry.kind)) return null
  return (
    <>
      <button type="button" className="linkbtn" onClick={() => setOpen(true)}>{label}</button>
      {open && <ReasonDialog title="Reverse this entry?" confirmLabel="Reverse entry"
        text={`${shortDay(entry.date)}: ${entry.note || entry.kind}, ${money(entry.amount)}. An opposite entry cancels it, the money goes back where it came from and any invoice or bill it settled is open again. If its day was closed, an owner must reopen that day first.`}
        onConfirm={(reason) => actions.reverseEntry({ id: entry.id, reason })} onClose={() => setOpen(false)} />}
    </>
  )
}
const shortDay = (d) => { const t = new Date(d + 'T00:00:00'); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) }

/** Downloads the rows on screen as a CSV file that opens in Excel. */
export function ExportButton({ name, columns, rows, label = 'Export to Excel' }) {
  return <button type="button" className="btn sm" data-noprint onClick={() => downloadCsv(name, columns, rows)} disabled={!rows.length}>{label}</button>
}