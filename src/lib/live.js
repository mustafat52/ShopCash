import { useSyncExternalStore } from 'react'
import { createClient } from '@supabase/supabase-js'
import { addMonths, todayStr } from './dates'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = !!(URL && KEY)
const sb = configured ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null
const SNAP = 'shopcash-live-snapshot-v1'

const empty = () => ({ v: 4, ready: false, loaded: false, stale: false, loadError: '', user: null, movements: [], invoices: [], bills: [], cheques: [], statement: [], statementOpening: 0, closedDays: {}, loans: [], actuals: {}, settings: {}, acctView: null, parties: [] })
let state = empty()
const listeners = new Set()
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
export const useStore = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, () => state)

/* ------------------------------------------------------------- loading */
async function fetchAll(table, order) {
  const out = []
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select('*')
    for (const o of [].concat(order)) q = q.order(o)
    const { data, error } = await q.range(from, from + 999)
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}
const num = (x) => Number(x)

async function loadOwner() {
  const [inv, bills, mov, al, st, cd, loans, lp, settings, actuals, chq] = await Promise.all([
    fetchAll('invoices', 'id'), fetchAll('bills', 'id'), fetchAll('movements', 'id'), fetchAll('allocations', 'id'),
    fetchAll('statement_lines', 'id'), fetchAll('closed_days', 'date'), fetchAll('loans', 'id'), fetchAll('loan_payments', 'loan_id'), fetchAll('settings', 'key'), fetchAll('actuals', 'month'), fetchAll('cheques', 'id'),
  ])
  // A cancelled sale or bill, and an entry that was reversed together with its cancelling twin, no longer exist as far as the screens
  // are concerned. They stay in the database (and in the Activity log) so nothing is ever lost.
  const reversedIds = new Set(mov.filter((m) => m.reversal_of).map((m) => m.reversal_of))
  const liveMov = mov.filter((m) => !m.reversal_of && !reversedIds.has(m.id))
  const liveInv = inv.filter((i) => !i.voided_at)
  const liveBills = bills.filter((b) => !b.voided_at)
  const allocBy = {}
  for (const a of al) (allocBy[a.movement_id] ||= []).push({ type: a.invoice_id ? 'invoice' : 'bill', id: a.invoice_id || a.bill_id, amount: num(a.amount) })
  // Party contact details. Tolerated missing so the app still loads if it is deployed
  // before supabase/03_party_profiles.sql has been run (editing then asks for that file).
  let parties = []
  try { parties = await fetchAll('parties', 'name') } catch (e) { parties = [] }
  const closedDays = {}
  for (const c of cd) closedDays[c.date] = { by: c.closed_by, expected: num(c.expected), counted: num(c.counted), diff: num(c.diff), reason: c.reason, uncounted: !!c.uncounted }
  return {
    invoices: liveInv.map((i) => ({ id: i.id, no: i.no, date: i.date, customer: i.customer, type: i.type, amount: num(i.amount), terms: i.terms, discount: num(i.discount), discountDate: i.discount_date, remarks: i.remarks })),
    cheques: chq.filter((c) => !c.voided_at).map((c) => ({ id: c.id, supplier: c.supplier, no: c.no, date: c.date, amount: num(c.amount), note: c.note || '', clearedOn: c.cleared_on || null })),
    bills: liveBills.map((b) => ({ id: b.id, no: b.no, date: b.date, supplier: b.supplier, amount: num(b.amount), terms: b.terms, pdcDate: b.pdc_date, chequeNo: b.cheque_no || '', chequeId: b.cheque_id || null, supplierInv: b.supplier_inv, remarks: b.remarks, discount: num(b.discount), discountDate: b.discount_date })),
    movements: liveMov.map((m) => ({ id: m.id, date: m.date, from: m.from_acct, to: m.to_acct, amount: num(m.amount), kind: m.kind, note: m.note, category: m.category || undefined, by: m.by_name || '', method: m.method || '', partner: m.partner || '', refLoan: m.ref_loan, alloc: allocBy[m.id] || [] })),
    statement: st.map((l) => ({ id: l.id, date: l.date, desc: l.descr, in: num(l.money_in), out: num(l.money_out), movementId: l.movement_id })),
    statementOpening: num(settings.find((x) => x.key === 'statement_opening')?.value || 0),
    closedDays,
    loans: loans.filter((l) => !l.voided_at).map((l) => {
      const paid = {}
      for (const p of lp.filter((x) => x.loan_id === l.id)) paid[p.n] = { date: p.date, movementId: p.movement_id }
      return { id: l.id, lender: l.lender, kind: l.kind, principal: num(l.principal), installment: num(l.installment), term: l.term, dateReceived: l.date_received, lumpDue: l.lump_due, contingent: num(l.contingent), repaidBefore: num(l.repaid_before), dues: Array.from({ length: l.term }, (_, i) => addMonths(l.first_due, i)), paid }
    }),
    actuals: Object.fromEntries(actuals.map((a) => [a.month, { sales: num(a.sales), gp: num(a.gross_profit) }])),
    settings: Object.fromEntries(settings.map((x) => [x.key, x.value])),
    parties: parties.map((p) => ({ kind: p.kind, name: p.name, phone: p.phone || '', email: p.email || '', extra: p.extra || '' })),
    acctView: null,
  }
}
async function loadAccountant() {
  const { data: v, error } = await sb.rpc('accountant_view')
  if (error) throw error
  return {
    acctView: { date: v.date, till: v.till, nextInvoiceNo: v.nextInvoiceNo, customers: v.customers, unclosed: v.unclosed || [],
      openInvoices: (v.openInvoices || []).map((i) => ({ ...i, party: i.customer, amount: num(i.amount), discount: num(i.discount), balance: num(i.balance) })),
      openBills: (v.openBills || []).map((b) => ({ ...b, party: b.supplier, amount: num(b.amount), discount: num(b.discount), balance: num(b.balance) })),
      suppliers: v.suppliers || [], todayLog: (v.todayLog || []).map((m) => ({ ...m, amount: num(m.amount) })) },
    invoices: v.invoices.map((i) => ({ ...i, amount: num(i.amount), paidOverride: num(i.paid), discount: num(i.discount), remarks: i.remarks || '' })),
    movements: [], bills: [], statement: [], loans: [], statementOpening: 0, parties: [],
    closedDays: v.closed ? { [v.date]: { by: v.closed.by, expected: num(v.closed.expected), counted: num(v.closed.counted), diff: num(v.closed.diff), reason: v.closed.reason, uncounted: !!v.closed.uncounted } } : {},
  }
}

let refreshing = null
export function refresh() {
  if (!state.user) return Promise.resolve()
  if (refreshing) return refreshing
  refreshing = (async () => {
    try {
      const data = state.user.role === 'owner' ? await loadOwner() : await loadAccountant()
      set({ ...data, loaded: true, stale: false, loadError: '' })
      try { localStorage.setItem(SNAP, JSON.stringify({ uid: state.user.id, data, at: Date.now() })) } catch (e) { /* storage blocked */ }
    } catch (e) {
      if (!navigator.onLine) restoreSnapshot()
      else set({ loadError: e.message || 'Could not load data.' })
    } finally { refreshing = null }
  })()
  return refreshing
}
function restoreSnapshot() {
  try {
    const snap = JSON.parse(localStorage.getItem(SNAP) || 'null')
    if (snap && snap.uid === state.user?.id) set({ ...snap.data, loaded: true, stale: true })
  } catch (e) { /* ignore */ }
}

/* ---------------------------------------------------------------- auth */
let channel = null
function subscribe() {
  if (channel) { sb.removeChannel(channel); channel = null }
  if (state.user?.role !== 'owner') return
  let t
  channel = sb.channel('shop-changes').on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(t); t = setTimeout(refresh, 400) }).subscribe()
}
async function enter(authUser) {
  const { data, error } = await sb.from('profiles').select('*').eq('id', authUser.id).maybeSingle()
  if (error || !data) {
    if (!navigator.onLine) { set({ user: { id: authUser.id, name: authUser.email, role: 'owner' } }); restoreSnapshot(); return {} }
    await sb.auth.signOut()
    return { error: error ? error.message : 'This login has no profile. Ask an owner to set your role.' }
  }
  set({ user: { id: data.id, name: data.name, role: data.role } })
  await refresh()
  subscribe()
  return {}
}
async function init() {
  if (!configured) return
  try {
    const { data } = await sb.auth.getSession()
    if (data.session) await enter(data.session.user)
  } catch (e) { /* offline at start: fall through to login */ }
  set({ ready: true })
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { if (channel) sb.removeChannel(channel); channel = null; set({ ...empty(), ready: true }) } })
  const wake = () => { if (document.visibilityState === 'visible') refresh() }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', refresh)
  // when the shop date rolls over while the app is open, load the new day
  let day = todayStr()
  setInterval(() => { const t = todayStr(); if (t !== day) { day = t; refresh() } }, 30000)
}
init()

/* --------------------------------------------------------------- actions */
let inflight = false
async function rpc(fn, args) {
  if (inflight) return { error: 'Please wait, the last entry is still saving.' }
  if (!navigator.onLine) return { error: 'You are offline. Nothing was saved.' }
  inflight = true
  try {
    const { data, error } = await sb.rpc(fn, args)
    if (error) return { error: /fetch|network/i.test(error.message) ? 'No connection. Nothing was saved.' : error.message }
    await refresh()
    return { ok: true, data }
  } catch (e) {
    return { error: 'No connection. Nothing was saved.' }
  } finally { inflight = false }
}

const normDate = (d) => {
  const m = String(d).trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  const x = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : String(d).trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null
}
const cells = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(',').map((p) => p.trim().replace(/^"|"$/g, '')))
const money = (x) => parseFloat(String(x || '').replace(/[^0-9.-]/g, '')) || 0

export const actions = {
  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return { error: /fetch|network/i.test(error.message) ? 'No connection.' : 'Wrong email or password.' }
    return enter(data.user)
  },
  async logout() { await sb.auth.signOut(); set({ ...empty(), ready: true }) },
  async login() { return { error: 'Use signIn' } },
  retry: () => refresh(),
  async reset() { return { error: 'Not available on live data.' } },

  addSale: (a) => rpc('add_sale', { p_date: a.date, p_no: String(a.no), p_customer: a.customer, p_type: a.type, p_amount: a.amount, p_terms: Number(a.terms) || 0, p_received: a.received || 0, p_mode: a.mode, p_remarks: a.remarks || '', p_discount: a.discount || 0, p_method: a.method || null }),
  receivePayment: (a) => rpc('receive_payment', { p_date: a.date, p_customer: a.customer, p_amount: a.amount, p_mode: a.mode, p_method: a.method || null }),
  receivePaymentManual: (a) => rpc('receive_payment_manual', { p_date: a.date, p_customer: a.customer, p_mode: a.mode, p_lines: a.lines, p_method: a.method || null }),
  addBill: (a) => rpc('add_bill', { p_date: a.date, p_no: String(a.no), p_supplier: a.supplier, p_amount: a.amount, p_terms: Number(a.terms) || 0, p_pdc: a.pdcDate || null, p_supplier_inv: a.supplierInv || '', p_remarks: a.remarks || '', p_discount: a.discount || 0 }),
  payBills: (a) => rpc('pay_bills', { p_date: a.date, p_supplier: a.supplier, p_amount: a.amount, p_from: a.from, p_method: a.method || null }),
  issueCheque: (a) => rpc('issue_cheque', { p_supplier: a.supplier, p_bill_ids: a.ids, p_no: a.no, p_date: a.date, p_note: a.note || '' }),
  clearCheque: (a) => rpc('clear_cheque', { p_id: a.id, p_date: a.date || null, p_bank: a.bank !== false }),
  cancelCheque: (a) => (String(a.reason || '').trim() ? rpc('cancel_cheque', { p_id: a.id, p_reason: a.reason }) : { error: 'Enter the reason.' }),
  payBillsManual: (a) => rpc('pay_bills_manual', { p_date: a.date, p_supplier: a.supplier, p_from: a.from, p_lines: a.lines, p_method: a.method || null }),
  setDiscount: (a) => rpc('set_discount', { p_kind: a.kind, p_id: a.id, p_amount: a.amount || 0, p_date: a.date || null }),
  acctReceive: (a) => rpc('acct_receive', { p_customer: a.customer, p_mode: a.mode, p_lines: a.lines, p_method: a.method || null }),
  acctPaySupplier: (a) => rpc('acct_pay_supplier', { p_supplier: a.supplier, p_lines: a.lines }),
  acctExpense: (a) => rpc('acct_expense', { p_amount: a.amount, p_category: a.category, p_note: a.note || '' }),
  addExpense: (a) => rpc('add_expense', { p_date: a.date, p_from: a.from, p_amount: a.amount, p_category: a.category, p_note: a.note || '' }),
  moveCash: (a) => rpc('move_cash', { p_date: a.date, p_kind: a.kind, p_owner: a.owner || null, p_amount: a.amount, p_note: a.note || '', p_category: a.category || null }),
  addBankEntry: (a) => rpc('add_bank_entry', { p_date: a.date, p_type: a.type, p_party: a.party || '', p_amount: a.amount, p_note: a.note || '', p_method: a.method || 'Transfer' }),
  closeDay: (a) => (Number.isNaN(a.counted) ? { error: 'Enter the cash counted.' } : rpc('close_day', { p_date: a.date, p_counted: a.counted, p_reason: a.reason || '' })),
  reopenDay: (date) => rpc('reopen_day', { p_date: date }),
  closeUncounted: (a) => rpc('close_uncounted', { p_date: a.date, p_reason: a.reason || '' }),
  payInstallment: (a) => rpc('pay_installment', { p_loan_id: a.loanId, p_n: a.n, p_from: a.from || 'bank', p_date: a.date }),
  repayLoan: (a) => rpc('repay_loan', { p_loan_id: a.loanId, p_amount: a.amount, p_from: a.from, p_date: a.date }),
  setLoanContingent: (a) => rpc('set_loan_contingent', { p_loan_id: a.loanId, p_amount: a.amount || 0 }),
  saveSettings: (obj) => rpc('save_settings', { p: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v ?? '')])) }),
  saveActual: (a) => rpc('save_actual', { p_month: a.month, p_sales: a.sales === '' || a.sales == null ? null : Number(a.sales), p_gp: a.gp === '' || a.gp == null ? null : Number(a.gp) }),
  editEntry: (a) => (String(a.reason || '').trim() ? rpc('edit_entry', { p_id: a.id, p_date: a.date, p_amount: a.amount, p_note: a.note ?? null, p_category: a.category || null, p_account: a.account || null, p_method: a.method || null, p_reason: a.reason }) : { error: 'Enter the reason for the change.' }),
  deleteLoan: (a) => (String(a.reason || '').trim() ? rpc('delete_loan', { p_id: a.id, p_reason: a.reason }) : { error: 'Enter the reason.' }),
  editLoan: (a) => (String(a.reason || '').trim() ? rpc('edit_loan', { p_id: a.id, p_lender: a.lender, p_installment: a.installment || 0, p_term: a.term || 0, p_first_due: a.firstDue || null, p_lump_due: a.lumpDue || null, p_contingent: a.contingent || 0, p_repaid_before: a.repaidBefore || 0, p_reason: a.reason }) : { error: 'Enter the reason for the change.' }),
  editCheque: (a) => (String(a.reason || '').trim() ? rpc('edit_cheque', { p_id: a.id, p_no: a.no, p_date: a.date, p_note: a.note || '', p_reason: a.reason }) : { error: 'Enter the reason for the change.' }),
  reverseEntry: (a) => (String(a.reason || '').trim() ? rpc('reverse_entry', { p_id: a.id, p_reason: a.reason }) : { error: 'Enter the reason.' }),
  editBill: (a) => (String(a.reason || '').trim() ? rpc('edit_bill', { p_id: a.id, p_supplier: a.supplier, p_amount: a.amount, p_discount: a.discount || 0, p_terms: a.terms === '' || a.terms == null ? null : Number(a.terms), p_supplier_inv: a.supplierInv || '', p_remarks: a.remarks || '', p_reason: a.reason, p_cheque_no: a.chequeNo || null, p_pdc_date: a.pdcDate || null }) : { error: 'Enter the reason for the change.' }),
  editInvoice: (a) => (String(a.reason || '').trim() ? rpc('edit_invoice', { p_id: a.id, p_customer: a.customer, p_amount: a.amount, p_discount: a.discount || 0, p_terms: a.terms === '' || a.terms == null ? null : Number(a.terms), p_remarks: a.remarks || '', p_reason: a.reason }) : { error: 'Enter the reason for the change.' }),
  voidSale: (a) => (String(a.reason || '').trim() ? rpc('void_sale', { p_id: a.id, p_reason: a.reason }) : { error: 'Enter the reason.' }),
  voidBill: (a) => (String(a.reason || '').trim() ? rpc('void_bill', { p_id: a.id, p_reason: a.reason }) : { error: 'Enter the reason.' }),
  async activityFeed() {
    if (!navigator.onLine) return { error: 'You are offline.' }
    const { data, error } = await sb.rpc('activity_feed', { p_limit: 400 })
    return error ? { error: error.message } : { ok: true, data }
  },
  autoMatch: () => rpc('auto_match', {}),
  recordFromLine: (id, kind) => rpc('record_from_line', { p_line_id: id, p_kind: kind }),
  async importStatement(text) {
    const lines = []
    for (const c of cells(text)) {
      const date = normDate(c[0]); if (!date || c.length < 3) continue
      lines.push({ date, desc: c[1], in: money(c[2]), out: money(c[3]) })
    }
    if (!lines.length) return { error: 'No valid lines found. Use: date, description, money in, money out.' }
    return rpc('import_statement', { p_lines: lines })
  },

  // one-time setup
  setupOpening: (a) => rpc('setup_opening', { p_date: a.date, p_till: a.till || 0, p_bank: a.bank || 0, p_stmt_open: a.stmtOpen || 0 }),
  async importInvoices(text) {
    const rows = cells(text).map((c) => ({ no: c[0], date: normDate(c[1]), customer: c[2], amount: money(c[3]), terms: parseInt(c[4], 10) || 0 })).filter((r) => r.date && r.customer && r.amount > 0)
    if (!rows.length) return { error: 'No valid lines. Use: invoice no, date, customer, amount outstanding, credit days.' }
    return rpc('import_open_invoices', { p: rows })
  },
  async importBills(text) {
    const rows = cells(text).map((c) => ({ no: c[0], date: normDate(c[1]), supplier: c[2], amount: money(c[3]), terms: parseInt(c[4], 10) || 0, pdc: c[5] ? normDate(c[5]) : '' })).filter((r) => r.date && r.supplier && r.amount > 0)
    if (!rows.length) return { error: 'No valid lines. Use: bill no, date, supplier, amount outstanding, credit days, cheque date (optional).' }
    return rpc('import_open_bills', { p: rows })
  },
  async updateParty(a) {
    const r = await rpc('update_party', { p_kind: a.kind, p_old_name: a.oldName, p_name: a.name, p_phone: a.phone || '', p_email: a.email || '', p_extra: a.extra || '' })
    if (r && r.error && /update_party|parties|schema cache/i.test(r.error)) return { error: 'Profile details are not set up in the database yet. Run supabase/03_party_profiles.sql once in Supabase, then try again.' }
    return r
  },
  // Data Backup (owner only): every row of every business table, fetched fresh
  // from the database in pages of 1,000 — including cancelled/reversed records
  // the screens hide. The accountant has no table access, and this also refuses
  // here, so he can never export. Passwords/secrets are never in these tables;
  // profiles are reduced to name + role by the exporter.
  async exportAllData() {
    if (state.user?.role !== 'owner') return { error: 'Only an owner can export the data.' }
    if (!navigator.onLine) return { error: 'You are offline. Connect to the internet, then export.' }
    const tables = [
      ['profiles', 'name'], ['settings', 'key'], ['invoices', 'id'], ['bills', 'id'], ['movements', 'id'],
      ['allocations', 'id'], ['statement_lines', 'id'], ['closed_days', 'date'], ['loans', 'id'],
      ['loan_payments', ['loan_id', 'n']], ['partners', 'acct'], ['actuals', 'month'],
      ['cheques', 'id'], ['activity_log', 'id'],
    ]
    try {
      const out = {}
      for (const [t, order] of tables) out[t] = await fetchAll(t, order)
      // Party contact details: if 03_party_profiles.sql has not been run yet the
      // table does not exist and there is nothing to lose — export the rest and
      // let the Summary sheet say so, instead of failing the whole backup.
      try { out.parties = await fetchAll('parties', ['kind', 'name_key']); out.partiesMissing = false }
      catch (e) { out.parties = []; out.partiesMissing = true }
      return { ok: true, data: out, by: state.user.name }
    } catch (e) {
      return { error: /fetch|network/i.test(e.message || '') ? 'No connection. Nothing was exported.' : (e.message || 'Export failed.') }
    }
  },
  addLoan: (a) => rpc('add_loan', { p_lender: a.lender, p_principal: a.principal || 0, p_installment: a.installment || 0, p_term: a.term || 0, p_first_due: a.firstDue || null, p_paid: a.paid || 0, p_kind: a.kind || 'installment', p_date_received: a.dateReceived || null, p_receive_to: a.receiveTo || null, p_lump_due: a.lumpDue || null, p_contingent: a.contingent || 0, p_repaid_before: a.repaidBefore || 0 }),
}