export const pad = (n) => String(n).padStart(2, '0')
export const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const TZ = (import.meta.env && import.meta.env.VITE_TIMEZONE) || 'Asia/Dubai'
const tzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
export const todayStr = () => tzFmt.format(new Date())
export const parse = (s) => new Date(s + 'T00:00:00')
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmtDate(d) }
export const addMonths = (s, n) => { const d = parse(s); d.setMonth(d.getMonth() + n); return fmtDate(d) }
export const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5)
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100
export const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const showDate = (s) => (s ? parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const shortDate = (s) => (s ? parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')
export const monthStart = (s) => s.slice(0, 8) + '01'
