import { useState } from 'react'
import { actions } from '../lib/data'
import { todayStr } from '../lib/dates'
import { Card, Field, useResult } from '../components'
import { downloadBackup } from '../lib/export'

export default function Setup({ s }) {
  const res = useResult()
  const t = todayStr()
  const done = s.movements.some((m) => m.kind === 'opening')
  const [o, setO] = useState({ date: t, till: '', bank: '', stmtOpen: '' })
  const [inv, setInv] = useState('')
  const [bil, setBil] = useState('')
  const [pa, setPa] = useState({ ownerA: String(s.partners?.ownerA || ''), ownerB: String(s.partners?.ownerB || '') })
  const n = (x) => parseFloat(x) || 0
  const [shop, setShop] = useState({ name: s.settings?.shop_name || '', contact: s.settings?.shop_contact || '' })
  return (
    <>
      <div className="topbar"><div><h1>Setup</h1><div className="muted">One-time start of the real books. Do these in order, once.</div></div></div>
      <Card title="Shop details" right="Printed on invoices and statements, and used in reminder messages">
        <div className="fgrid">
          <Field label="Shop name" id="sh-n"><input id="sh-n" value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} /></Field>
          <Field label="Address and phone (one line)" id="sh-c"><input id="sh-c" value={shop.contact} onChange={(e) => setShop({ ...shop, contact: e.target.value })} /></Field>
          <div className="field"><label>&nbsp;</label><button className="btn primary" onClick={async () => res(await actions.saveSettings({ shop_name: shop.name.trim(), shop_contact: shop.contact.trim() }), 'Shop details saved.')}>Save shop details</button></div>
        </div>
      </Card>
      <Card title="1. Opening balances" right={done ? 'Already set' : 'Cash and bank as they are on the start date'}>
        <form className="stack" onSubmit={async (e) => { e.preventDefault(); res(await actions.setupOpening({ date: o.date, till: n(o.till), bank: n(o.bank), stmtOpen: n(o.stmtOpen) || n(o.bank) }), 'Opening balances saved.') }}>
          <div className="fgrid">
            <Field label="Start date" id="so-d"><input id="so-d" type="date" max={t} value={o.date} onChange={(e) => setO({ ...o, date: e.target.value })} /></Field>
            <Field label="Cash in the shop till" id="so-t"><input id="so-t" inputMode="decimal" value={o.till} onChange={(e) => setO({ ...o, till: e.target.value })} /></Field>
            <Field label="Bank balance" id="so-b"><input id="so-b" inputMode="decimal" value={o.bank} onChange={(e) => setO({ ...o, bank: e.target.value })} /></Field>
            <Field label="Bank statement balance on that date" id="so-s"><input id="so-s" inputMode="decimal" placeholder="Same as bank balance" value={o.stmtOpen} onChange={(e) => setO({ ...o, stmtOpen: e.target.value })} /></Field>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" disabled={done}>Save opening balances</button></div>
        </form>
      </Card>
      <Card title="2. Customers who still owe you" right="Only what is outstanding today">
        <div className="stack">
          <div className="muted small">One line each: invoice no, date, customer, amount outstanding, credit days. Example: 2611001, 15/11/2026, Gulf Builders, 4800, 30</div>
          <textarea rows={5} style={{ padding: 10 }} aria-label="Open invoices" value={inv} onChange={(e) => setInv(e.target.value)} />
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={async () => { if (res(await actions.importInvoices(inv), 'Open invoices imported.')) setInv('') }}>Import invoices</button></div>
        </div>
      </Card>
      <Card title="3. Suppliers you still owe" right="Only what is outstanding today">
        <div className="stack">
          <div className="muted small">One line each: bill no, date, supplier, amount outstanding, credit days, cheque date (optional). Example: 1004, 10/11/2026, Steel Supplier, 12600, 0, 20/12/2026</div>
          <textarea rows={5} style={{ padding: 10 }} aria-label="Open bills" value={bil} onChange={(e) => setBil(e.target.value)} />
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={async () => { if (res(await actions.importBills(bil), 'Open bills imported.')) setBil('') }}>Import bills</button></div>
        </div>
      </Card>
      <Card title="4. What each partner already owes the business" right="From the Excel, if any. Later withdrawals and repayments are added to it.">
        <div className="fgrid">
          <Field label="Yusuf, amount due" id="sp-a"><input id="sp-a" inputMode="decimal" value={pa.ownerA} onChange={(e) => setPa({ ...pa, ownerA: e.target.value })} /></Field>
          <Field label="Hunaid, amount due" id="sp-b"><input id="sp-b" inputMode="decimal" value={pa.ownerB} onChange={(e) => setPa({ ...pa, ownerB: e.target.value })} /></Field>
          <div className="field"><label>&nbsp;</label><button className="btn primary" onClick={async () => { const a = await actions.setPartnerOpening({ partner: 'ownerA', amount: n(pa.ownerA) }); const b = await actions.setPartnerOpening({ partner: 'ownerB', amount: n(pa.ownerB) }); res(a.error ? a : b, 'Saved.') }}>Save</button></div>
        </div>
      </Card>
      <Card title="5. Loans"><div className="muted">Add loans, with their installments already paid, on the Loans screen.</div></Card>
      <Card title="Backup" right="A copy of the books outside the system">
        <div className="stack">
          <div className="muted">Downloads every sale, bill, money entry, loan and setting as one file you can keep. Do it at the end of each month, or before any big change. Every list also has an Export to Excel button for the rows you are looking at.</div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={() => { downloadBackup(s); res({}, 'Backup file downloaded.') }}>Download a full backup</button></div>
          <div className="muted small">The database itself is also backed up by Supabase. Check under Project Settings, Database, Backups in your Supabase project that it is switched on for your plan.</div>
        </div>
      </Card>
    </>
  )
}