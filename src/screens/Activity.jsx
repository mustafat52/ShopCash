import { useEffect, useMemo, useState } from 'react'
import { actions } from '../lib/data'
import { money } from '../lib/dates'
import { Card, Empty, ExportButton } from '../components'

const when = (iso) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}
const tagFor = (a) => (/reversed|cancelled|reopened/i.test(a) ? 'rev' : /without a count/i.test(a) ? 'can' : '')

export default function Activity() {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('All')
  const load = async () => {
    setErr('')
    const r = await actions.activityFeed()
    if (r.error) { setErr(r.error); setRows((x) => x || []) } else setRows(r.data)
  }
  useEffect(() => { load() }, [])
  const kinds = useMemo(() => ['All', ...new Set((rows || []).map((r) => r.action))], [rows])
  const shown = (rows || []).filter((r) => (kind === 'All' || r.action === kind) && (!q || `${r.who} ${r.action} ${r.detail}`.toLowerCase().includes(q.trim().toLowerCase())))
  const flagged = (rows || []).filter((r) => tagFor(r.action)).length
  return (
    <>
      <div className="topbar"><div><h1>Activity log</h1><div className="muted">Who entered or changed what, and when. Nothing here can be edited.</div></div>
        <div className="row"><button className="btn" onClick={load}>Refresh</button></div></div>
      {err && <div className="callout bad" role="alert"><span>{err}</span></div>}
      <Card title="Recent activity" right={<span className="row" style={{ gap: 10 }}>{rows ? `${shown.length} shown` : 'Loading...'}<ExportButton name="activity-log" rows={shown} columns={[['When', (r) => r.at], ['Who', (r) => r.who], ['What', (r) => r.action], ['Details', (r) => r.detail], ['Amount', (r) => r.amount ?? '']]} /></span>}>
        <div className="find">
          <input type="search" placeholder="Search by name, invoice, customer or note" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the activity log" />
          <div className="chips" role="group" aria-label="Filter by type">
            {kinds.map((k) => <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
          </div>
        </div>
        {flagged > 0 && <div className="muted small" style={{ marginTop: 10 }}>{flagged} reversal, cancellation or reopened day in this list. They are marked in amber or red.</div>}
        {rows && !shown.length ? <Empty>Nothing matches.</Empty> : (
          <div className="tw feed" style={{ marginTop: 10 }}><table>
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th><th className="num">Amount</th></tr></thead>
            <tbody>{shown.map((r, i) => (
              <tr key={i}><td className="when">{when(r.at)}</td><td>{r.who || ''}</td><td><span className={`tag ${tagFor(r.action)}`}>{r.action}</span></td><td>{r.detail}</td><td className="num">{r.amount != null ? money(Number(r.amount)) : ''}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="muted small" style={{ marginTop: 10 }}>Shows the latest 400 items. Times are in your device's time zone.</div>
      </Card>
    </>
  )
}