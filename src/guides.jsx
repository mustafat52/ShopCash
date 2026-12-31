import { useState } from 'react'

/** What each page is for. Plain words, written for someone using the system for the first time. */
export const GUIDES = {
  dashboard: {
    what: 'Where all the money is right now: the shop till, Yusuf, Hunaid and the bank. The four add up to the total, because every figure is calculated from the entries.',
    steps: ['Start the day here. "Needs attention" lists anything late or unfinished.', 'Press "Move cash" when an owner takes cash home, banks it or hands it back.', 'Amber or red boxes mean cash has been carried for more than a day.'],
    note: 'Nothing is typed on this page. To change a figure, record the entry on the page where it belongs, for example a sale on Sales.',
  },
  actions: {
    what: 'Your to-do list for today: customers and suppliers who are late, loan installments, cheques about to clear, and what is due in the next 7 days.',
    steps: ['Tap a box at the top to jump to its list.', 'Use the button on each list to go straight to the place where the job is done.', 'A green "All clear" means there is nothing to chase.'],
  },
  sales: {
    what: 'Every sale, what was received and what is still owed. Record new sales here, collect payments on older ones and search or follow up by invoice, customer or status.',
    steps: ['Enter the amount and any discount (in dirhams). "Received now" fills itself in as amount minus discount.', 'Sale type is Cash, POS (card), Bank (transfer or cheque) or Credit. If the customer gives no name it is a "Cash customer". If the customer pays only part, the type switches to Credit by itself and the customer\'s name is required, so the balance can be followed up.', 'To collect later, use "Receive a payment": pick the customer (or type an invoice number), see everything he owes, and choose which invoices the money settles. You can also click an invoice number in the list to open it.', 'Use the filter buttons (Open, Overdue, Due soon, Paid) to follow up.', 'Inside an invoice you can print it, reverse a payment that was entered wrongly, or cancel the whole sale.'],
    note: '"Credit" means the customer pays later. A card payment is POS and goes to the bank. A paid invoice is locked, and a discount can only be given while something is still owed. A mistake is never edited. A reversal or cancellation (owners only, with a reason) puts the money back and keeps a record.',
  },
  purchases: {
    what: 'What we owe suppliers. Enter bills when they arrive and record each payment against them.',
    steps: ['"Enter a supplier bill" records the bill with its due date.', '"Pay a supplier": pick the supplier (or type a bill number) to see all his bills and payments. Choose which bills this payment settles, several at a time if you like.', 'The money can come from the bank, the till, or cash Yusuf or Hunaid is carrying.', 'Click a bill number to open it, see its payments, pay it, or cancel it if it was entered by mistake.', 'Use the filter buttons to follow up what is overdue or due soon.'],
  },
  expenses: {
    what: 'Day-to-day costs such as tea, fuel and repairs.',
    steps: ['Pick the category and the amount.', 'Choose where the money came from: the till, the bank or cash an owner is carrying. It leaves that place at the same moment.', 'The list below shows every expense, newest first.'],
    note: 'You cannot pay out more than the chosen place holds. An expense entered by mistake can be reversed from the list (owners only).',
  },
  custody: {
    what: 'Tracks cash an owner has taken from the till until it is banked, returned, spent or used to pay a supplier. This is how the system always knows who is holding which cash.',
    steps: ['Take: moves cash from the till to Yusuf or Hunaid.', 'Deposit: the owner banks it. The bank balance rises by itself, so nothing is entered twice.', 'Return puts it back in the till. Spend records a business cost paid from it.', 'An owner can also pay a supplier from the cash he carries. That is done on the Purchases page.'],
    note: 'An owner cannot hand over more than he is carrying. A wrong movement can be reversed from the list (owners only).',
  },
  dayclose: {
    what: 'The end-of-day count. Count the cash in the till, compare it with what the system expects and lock the day.',
    steps: ['Enter the counted amount. If it differs from the expected figure, a reason is required.', 'Closing locks that day\'s till entries.', 'An earlier day that was never closed shows in red until it is counted. An owner can close it.', 'A day with nothing to count can be closed without a count, with a reason. It is marked "Not counted".'],
    note: 'An owner can reopen a closed day to correct it. "Copy day summary" prepares a short message with the day\'s sales, expenses, till count and balances for the owners\' group.',
  },
  bank: {
    what: 'The bank ledger and the cheques waiting to clear. Bank entries come from sales, payments and cash deposits you already recorded, so you rarely type anything here.',
    steps: ['The ledger shows every entry with a running balance.', 'Cheques you have issued to suppliers are listed by month, with the bank balance you will have once they all clear.', 'A cheque that has been cashed is marked as cleared here, and only then does the money leave the bank.', '"Record a bank-only entry" is for something that happened only at the bank.', 'A wrong entry in the ledger can be reversed with the link at its right (owners only).'],
  },
  daily: {
    what: 'A day-by-day view of cash and bank: opening, money in, money out and closing for every date.',
    steps: ['Scroll the table to see how each day moved.', 'Pick a date to see its entries, including moves between the till and the owners.', 'The tracker shows whether each day was closed, short, over or not counted.'],
  },
  loans: {
    what: 'Loans the business has taken, what has been repaid and what is still owed.',
    steps: ['"Add a loan" records either monthly installments or one lump-sum repayment.', '"Repay or adjust" takes the payment from the bank or the till in one step.', 'The schedule shows which installments are paid and which are coming.'],
  },
  reports: {
    what: 'One page for the whole day: sales, money received by method, what customers owe, purchases and what we owe suppliers, expenses, and where the money is now.',
    steps: ['Use Previous, Next or the date box to look at any earlier day. Today is the default.', '"Day, week and month" compares the chosen day with the week (from Monday) and the month so far.', 'Customers and suppliers show what is owed as of now, with the overdue part in red. Click a supplier to open his page.', 'Press Print for a paper copy.'],
    note: 'The balances at the bottom are always as of now, whatever date is chosen.',
  },
  supplier: {
    what: 'Everything about one supplier: what we owe him bill by bill, when the next payment is due, and every payment made.',
    steps: ['The boxes at the top show the total due, what is overdue and the next payment date.', '"Pay ... bill by bill": enter the amount and it fills the oldest bill first, or type an amount against any bill. Choose where the money comes from, including an owner\'s carried cash.', 'Click a bill number to open that bill, give a discount or cancel it.', '"Payments made" shows which bills each payment settled. The full statement is at the bottom.'],
    note: 'To open a supplier from Pay a supplier, pick his name from the list or press the "Open full page" button.',
  },
  customers: {
    what: 'Who owes the shop money and how late it is, by invoice number or by customer. It works even when a sale has no customer name.',
    steps: ['Type an invoice number in the box at the top. Everything about that invoice appears, and "Open invoice" shows its payments, lets you take a payment and print it.', 'By invoice (the default) lists each open invoice, the most overdue first, with how many days late it is.', 'By customer groups the invoices of each named customer and gives a statement. Sales without a name are grouped as "Walk-in (no name)".', 'Every invoice and statement has a reminder message you can copy or send on WhatsApp. Check it before sending.'],
    note: 'Payments are taken inside the invoice, so each one is saved against the right invoice.',
  },
  activity: {
    what: 'A record of who entered or changed what, and when. Use it when a figure looks wrong or to see what happened on a day.',
    steps: ['Search by a person, an invoice number, a customer or a note.', 'The filter buttons narrow it to one kind of activity, for example "Entry reversed" or "Sale cancelled".', 'Reversals, cancellations and reopened days are marked in amber or red.'],
    note: 'It cannot be edited or deleted. Entries are never removed from the books. A mistake is cancelled by a reversal that stays on record.',
  },
  planning: {
    what: 'Looking ahead: a profit forecast, actual results month by month and growth scenarios.',
    steps: ['Start with Assumptions: monthly sales, gross profit, growth, loan installment and other fixed costs.', 'Forecast and Scenarios recalculate from those assumptions.', 'Actual results compares what really happened with the plan.'],
    note: 'These are estimates. They do not change any real figure in the books.',
  },
  backup: {
    what: 'A complete copy of the entire system as one Excel file, one sheet for each part of the books, all in the same format.',
    steps: ['Press "Export to Excel" and the file downloads straight away.', 'The first sheet, Summary, lists every sheet and how many records it holds.', 'Keep the file somewhere safe and private — it holds your full books.'],
    note: 'Owners only. Do it at the end of each month, or before any big change.',
  },
  setup: {
    what: 'The one-time start of the real books. Do the steps in order, once.',
    steps: ['1. Opening balances for the till, each owner and the bank.', '2 and 3. Customers who still owe you and suppliers you still owe.', '4. Loans are added on the Loans page.', 'Shop details (name and contact line) are printed on invoices and statements.', 'Backup downloads a copy of all the books. Do it monthly.'],
    note: 'After the books are live, new money should go through the normal pages, not through Setup.',
  },
  accountant: {
    what: 'Your page for today: record sales, collect payments from customers, note expenses and count the till at the end of the day. Payments to suppliers are made by an owner.',
    steps: ['The top boxes show the shop till at the start of the day and what it should hold now.', 'Enter each sale in the form. "Received now" fills itself in as amount minus discount.', 'Use the tabs: New sale, Collect payment (a customer paying what he owes from an earlier credit sale) and Expense.', 'If a customer pays only part of a sale, it becomes Credit and needs his name. To collect later, pick his name under Collect payment and choose which invoices the money settles.', 'Expenses come out of the shop till, so the till figure above drops at once.', 'Before you leave, count the cash, enter it under "End of day count" and close the day.'],
    note: 'Everything is for today only. Nothing here can be edited or deleted, and payments to suppliers are made by an owner. If an entry is wrong, tell an owner, who can correct it.',
  },
}

const KEY = (id) => 'guide:' + id
const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* storage may be blocked */ } }

/** A small "about this page" box. Closed by default; remembers which pages each person opened. */
export default function PageGuide({ id }) {
  const g = GUIDES[id]
  const [open, setOpen] = useState(() => read(KEY(id)) === 'open')
  if (!g) return null
  const hide = () => { write(KEY(id), null); setOpen(false) }
  const show = () => { write(KEY(id), 'open'); setOpen(true) }
  if (!open) return <div className="pguide mini" data-noprint><button type="button" className="gbtn" onClick={show} aria-label="Show the guide for this page"><span className="gq">?</span> Page guide</button></div>
  return (
    <aside className="pguide" aria-label="Guide to this page" data-noprint>
      <div className="ghead"><span className="gq">?</span><b>About this page</b>
        <span className="gspace" />
        <button type="button" className="gbtn" onClick={hide}>Hide</button></div>
      <p className="gwhat">{g.what}</p>
      {g.steps && <ul>{g.steps.map((x) => <li key={x}>{x}</li>)}</ul>}
      {g.note && <p className="gnote">{g.note}</p>}
    </aside>
  )
}