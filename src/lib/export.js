import { diffDays, money, showDate, round2 } from './dates'

// Downloads and print windows. Everything here runs in the browser; nothing is sent anywhere.
const esc = (v) => {
  const t = v === null || v === undefined ? '' : String(v)
  return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
}
const save = (name, text, type) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const stamp = () => new Date().toISOString().slice(0, 10)

/** columns: [[heading, row => value], ...]. A BOM is added so Excel reads accents and Arabic correctly. */
export function downloadCsv(name, columns, rows) {
  const lines = [columns.map(([h]) => esc(h)).join(','), ...rows.map((r) => columns.map(([, f]) => esc(f(r))).join(','))]
  save(`${name}-${stamp()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8')
}

/** One file with every table, so the books can be kept or restored outside the system. */
export function downloadBackup(s) {
  const keep = ['invoices', 'bills', 'movements', 'statement', 'closedDays', 'loans', 'actuals', 'settings', 'parties']
  const data = Object.fromEntries(keep.map((k) => [k, s[k]]))
  save(`shop-cash-backup-${stamp()}.json`, JSON.stringify({ app: 'shop-cash', saved: new Date().toISOString(), ...data }, null, 1), 'application/json')
}

export const html = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Opens a clean page and prints it. Returns false if the browser blocked the window. */
export function printPage(title, body) {
  const w = window.open('', '_blank', 'width=820,height=900')
  if (!w) return false
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${html(title)}</title><style>
    body{font:14px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#14202b;margin:32px;max-width:760px}
    h1{font-size:22px;margin:0} h2{font-size:15px;margin:22px 0 6px} .muted{color:#5a6772} .top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #14202b;padding-bottom:12px;margin-bottom:16px}
    table{width:100%;border-collapse:collapse} th,td{padding:7px 8px;border-bottom:1px solid #d3d9df;text-align:left} th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5a6772} .num{text-align:right;font-variant-numeric:tabular-nums}
    .tot td{font-weight:700;border-top:2px solid #14202b;border-bottom:0} .box{border:1px solid #d3d9df;border-radius:8px;padding:10px 14px;margin:10px 0} .big{font-size:20px;font-weight:700}
    .paid{display:inline-block;border:2px solid #256b34;color:#256b34;font-weight:700;padding:2px 12px;border-radius:6px;transform:rotate(-4deg)} .foot{margin-top:28px;font-size:12px;color:#5a6772}
    @media print{body{margin:12mm}}
  </style></head><body>${body}<script>window.onload=function(){setTimeout(function(){window.print()},200)}</script></body></html>`)
  w.document.close()
  return true
}

export const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); return true } catch {
    try { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok } catch { return false }
  }
}

export const isUnnamed = (name) => !name || /^(walk-?in|cash customer)$/i.test(String(name).trim())

/** The friendly reminder an owner can paste into WhatsApp. Works with or without a customer name, for one invoice or many. */
export function reminderText(shop, name, open, today) {
  const total = round2(open.reduce((a, i) => a + i.balance, 0))
  const late = open.filter((i) => i.due < today)
  const lines = open.map((i) => {
    const d = diffDays(today, i.due)
    return `- Invoice ${i.no} (${showDate(i.date)}): ${money(i.balance)}, due ${showDate(i.due)}${d > 0 ? `, ${d} day${d === 1 ? '' : 's'} overdue` : ''}`
  })
  const hello = isUnnamed(name) ? 'Hello,' : `Hello ${name},`
  return `${hello}\n\nThis is a friendly reminder from ${shop || 'us'} about the following outstanding invoice${open.length === 1 ? '' : 's'}:\n\n${lines.join('\n')}\n\nTotal outstanding: AED ${money(total)}${late.length ? ` (AED ${money(round2(late.reduce((a, i) => a + i.balance, 0)))} overdue)` : ''}.\n\nPlease let us know when we can expect the payment. If you have already paid, please ignore this message and accept our thanks.\n\nThank you,\n${shop || ''}`.trim()
}