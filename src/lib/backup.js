import { buildWorkbook } from './excel'

// Data Backup: the entire system as one Excel workbook, one sheet per table,
// every sheet in the same uniform format (see excel.js). Rows come fresh from
// the database (actions.exportAllData), so cancelled/reversed records the
// screens hide are included too. No passwords or secrets exist in these
// tables; user logins are exported as name + role only, and "created by"
// user ids are shown as the person's name.

const cap = (v) => (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1) : '')
const yesNo = (v) => (v ? 'Yes' : 'No')

export async function downloadExcelBackup(data, byName) {
  const nameOf = Object.fromEntries((data.profiles || []).map((p) => [p.id, p.name]))
  const who = (id) => (id ? nameOf[id] || '' : '')
  const sheets = [
    {
      name: 'Invoices', what: 'Every sale, including cancelled ones',
      columns: [
        ['ID', 8, 'int'], ['Invoice No', 14], ['Date', 13, 'date'], ['Customer', 26], ['Type', 10],
        ['Amount', 15, 'money'], ['Credit Days', 12, 'int'], ['Discount', 13, 'money'], ['Discount Date', 14, 'date'],
        ['Remarks', 30], ['Cancelled On', 17, 'datetime'], ['Cancel Reason', 26], ['Created By', 18], ['Created At', 17, 'datetime'],
      ],
      rows: data.invoices.map((i) => [i.id, i.no, i.date, i.customer, i.type, i.amount, i.terms, i.discount, i.discount_date, i.remarks, i.voided_at, i.void_reason, who(i.created_by), i.created_at]),
    },
    {
      name: 'Purchase Bills', what: 'Every supplier bill, including cancelled ones',
      columns: [
        ['ID', 8, 'int'], ['Bill No', 14], ['Date', 13, 'date'], ['Supplier', 26], ['Supplier Invoice No', 18],
        ['Amount', 15, 'money'], ['Credit Days', 12, 'int'], ['Cheque Date', 13, 'date'], ['Cheque No', 14], ['Cheque ID', 11, 'int'],
        ['Discount', 13, 'money'], ['Discount Date', 14, 'date'], ['Remarks', 30], ['Cancelled On', 17, 'datetime'],
        ['Cancel Reason', 26], ['Created By', 18], ['Created At', 17, 'datetime'],
      ],
      rows: data.bills.map((b) => [b.id, b.no, b.date, b.supplier, b.supplier_inv, b.amount, b.terms, b.pdc_date, b.cheque_no, b.cheque_id, b.discount, b.discount_date, b.remarks, b.voided_at, b.void_reason, who(b.created_by), b.created_at]),
    },
    {
      name: 'Money Entries', what: 'Every money movement: payments, expenses, transfers, reversals',
      columns: [
        ['ID', 8, 'int'], ['Date', 13, 'date'], ['From', 13], ['To', 13], ['Amount', 15, 'money'], ['Kind', 15],
        ['Category', 16], ['Method', 14], ['Note', 44], ['Entered By', 18], ['Partner', 11], ['Loan ID', 10, 'int'],
        ['Reversal Of', 12, 'int'], ['Created By', 18], ['Created At', 17, 'datetime'],
      ],
      rows: data.movements.map((m) => [m.id, m.date, m.from_acct, m.to_acct, m.amount, m.kind, m.category, m.method, m.note, m.by_name, m.partner, m.ref_loan, m.reversal_of, who(m.created_by), m.created_at]),
    },
    {
      name: 'Payment Allocations', what: 'Which invoices/bills each payment settled',
      columns: [['ID', 8, 'int'], ['Entry ID', 11, 'int'], ['Invoice ID', 12, 'int'], ['Bill ID', 10, 'int'], ['Amount', 15, 'money']],
      rows: data.allocations.map((a) => [a.id, a.movement_id, a.invoice_id, a.bill_id, a.amount]),
    },
    {
      name: 'Cheques', what: 'Post-dated cheques issued to suppliers',
      columns: [
        ['ID', 8, 'int'], ['Supplier', 26], ['Cheque No', 14], ['Date', 13, 'date'], ['Amount', 15, 'money'], ['Note', 34],
        ['Cleared On', 13, 'date'], ['Cancelled On', 17, 'datetime'], ['Cancel Reason', 26], ['Created By', 18], ['Created At', 17, 'datetime'],
      ],
      rows: data.cheques.map((c) => [c.id, c.supplier, c.no, c.date, c.amount, c.note, c.cleared_on, c.voided_at, c.void_reason, who(c.created_by), c.created_at]),
    },
    {
      name: 'Customers & Suppliers', what: data.partiesMissing
        ? 'Contact details — not set up yet (run supabase/03_party_profiles.sql)'
        : 'Customer/supplier contact details: phone, email, extra',
      columns: [['Type', 13], ['Name', 28], ['Phone', 18], ['Email', 30], ['Extra', 30], ['Updated At', 17, 'datetime']],
      rows: data.parties.map((p) => [cap(p.kind), p.name, p.phone, p.email, p.extra, p.updated_at]),
    },
    {
      name: 'Bank Statement', what: 'Imported bank statement lines',
      columns: [['ID', 8, 'int'], ['Date', 13, 'date'], ['Description', 48], ['Money In', 15, 'money'], ['Money Out', 15, 'money'], ['Entry ID', 11, 'int']],
      rows: data.statement_lines.map((l) => [l.id, l.date, l.descr, l.money_in, l.money_out, l.movement_id]),
    },
    {
      name: 'Closed Days', what: 'End-of-day till counts',
      columns: [
        ['Date', 13, 'date'], ['Expected', 15, 'money'], ['Counted', 15, 'money'], ['Difference', 15, 'money'],
        ['Reason', 36], ['Closed By', 18], ['Not Counted', 13],
      ],
      rows: data.closed_days.map((c) => [c.date, c.expected, c.counted, c.diff, c.reason, c.closed_by, yesNo(c.uncounted)]),
    },
    {
      name: 'Loans', what: 'Loans taken by the business',
      columns: [
        ['ID', 8, 'int'], ['Lender', 26], ['Type', 13], ['Principal', 15, 'money'], ['Installment', 15, 'money'],
        ['Term', 9, 'int'], ['First Due', 13, 'date'], ['Date Received', 14, 'date'], ['Lump Due', 13, 'date'],
        ['Contingent', 15, 'money'], ['Repaid Before', 15, 'money'], ['Cancelled On', 17, 'datetime'], ['Cancel Reason', 26],
      ],
      rows: data.loans.map((l) => [l.id, l.lender, l.kind, l.principal, l.installment, l.term, l.first_due, l.date_received, l.lump_due, l.contingent, l.repaid_before, l.voided_at, l.void_reason]),
    },
    {
      name: 'Loan Payments', what: 'Loan installments paid',
      columns: [['Loan ID', 11, 'int'], ['Installment No', 15, 'int'], ['Date', 13, 'date'], ['Entry ID', 11, 'int']],
      rows: data.loan_payments.map((p) => [p.loan_id, p.n, p.date, p.movement_id]),
    },
    {
      name: 'Partners', what: 'Owner opening balances',
      columns: [['Account', 16], ['Opening Due', 16, 'money']],
      rows: data.partners.map((p) => [p.acct, p.opening_due]),
    },
    {
      name: 'Monthly Actuals', what: 'Actual monthly sales and gross profit',
      columns: [['Month', 13, 'date'], ['Sales', 16, 'money'], ['Gross Profit', 16, 'money']],
      rows: data.actuals.map((a) => [a.month, a.sales, a.gross_profit]),
    },
    {
      name: 'Settings', what: 'Shop and system settings',
      columns: [['Setting', 30], ['Value', 44]],
      rows: data.settings.map((x) => [x.key, x.value]),
    },
    {
      name: 'Users', what: 'Logins and roles (no passwords)',
      columns: [['Name', 28], ['Role', 16]],
      rows: data.profiles.map((p) => [p.name, cap(p.role)]),
    },
    {
      name: 'Activity Log', what: 'Who entered or changed what, and when',
      columns: [['ID', 8, 'int'], ['Date & Time', 17, 'datetime'], ['By', 18], ['Action', 28], ['Detail', 64], ['Amount', 15, 'money']],
      rows: data.activity_log.map((a) => [a.id, a.at, a.by_name, a.action, a.detail, a.amount]),
    },
  ].map((s) => ({ ...s, columns: s.columns.map(([label, width, format]) => ({ label, width, format })) }))

  const total = sheets.reduce((a, s) => a + s.rows.length, 0)
  const summary = {
    name: 'Summary', fitWidth: true, merges: ['B2:C2', 'B3:C3', 'B4:C4'],
    preamble: [
      { style: 'title', cells: ['Shop Cash — Data Backup'] },
      { style: 'label', cells: ['Exported on', new Date()] },
      { style: 'label', cells: ['Exported by', byName || ''] },
      { style: 'label', cells: ['Total records', String(total)] },
      { cells: [] },
    ],
    columns: [{ label: 'Sheet', width: 28 }, { label: 'Records', width: 13, format: 'int' }, { label: 'What it contains', width: 72 }],
    rows: sheets.map((s) => [s.name, s.rows.length, s.what]),
  }

  const blob = await buildWorkbook([summary, ...sheets])
  const filename = `shopcash-backup-${new Date().toISOString().slice(0, 10)}.xlsx`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return { filename, total, sheets: sheets.length + 1 }
}
