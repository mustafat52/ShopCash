import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { money } from './lib/dates'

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

export function Field({ label, id, children }) {
  return (
    <div className="field">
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