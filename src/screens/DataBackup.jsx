import { useState } from 'react'
import { actions } from '../lib/data'
import { downloadExcelBackup } from '../lib/backup'
import { Card } from '../components'

export default function DataBackup() {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [err, setErr] = useState('')

  const run = async () => {
    if (busy) return
    setBusy(true); setDone(''); setErr('')
    try {
      const r = await actions.exportAllData()
      if (r.error) { setErr(r.error); return }
      const out = await downloadExcelBackup(r.data, r.by)
      setDone(`Downloaded ${out.filename} — ${out.total.toLocaleString()} records across ${out.sheets} sheets. Keep it somewhere safe, outside this computer.`)
    } catch (e) {
      setErr('Export failed. Nothing was downloaded — please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="topbar"><div><h1>Data Backup</h1><div className="muted">A complete copy of the entire system, as one Excel file.</div></div></div>
      <Card title="Export all data" right="Owner only">
        <div className="stack">
          <div className="muted">
            One Excel file with a sheet for everything: invoices, purchase bills, money entries
            (payments and expenses), cheques, customers &amp; suppliers, bank statement, closed days,
            loans, settings, users and the activity log — including cancelled records, so nothing is missing.
            Every sheet is in the same format, with filters on and amounts and dates ready to sort and total in Excel.
          </div>
          <div className="row">
            <button className="btn primary" onClick={run} disabled={busy}>
              {busy ? 'Preparing export…' : 'Export to Excel'}
            </button>
            {busy && <span className="muted">Reading every record from the database…</span>}
          </div>
          {done && <div className="callout good" role="status">{done}</div>}
          {err && <div className="callout bad" role="alert">{err}</div>}
          <div className="muted small">
            The file contains your full books, so keep it private. Do this at the end of each month, or before any big change.
          </div>
        </div>
      </Card>
    </>
  )
}
