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
    steps: ['Enter the amount and any discount (in dirhams). "Received now" fills itself in as amount minus discount.', 'If the customer pays only part, the system asks you to record the sale as Credit, with the customer name and payment days.', 'To collect later, use "Receive a payment" and pick the invoice number, or click an invoice number in the list to open it.', 'Use the filter buttons (Open, Overdue, Due soon, Paid) to follow up.'],
    note: '"Credit" means the customer pays later. A card payment is POS and goes to the bank. A paid invoice is locked, and a discount can only be given while something is still owed.',
  },
  purchases: {
    what: 'What we owe suppliers. Enter bills when they arrive and record each payment against them.',
    steps: ['"Enter a supplier bill" records the bill with its due date.', '"Pay a supplier" takes the money from the till or the bank (cheque or transfer) in one step.', 'A payment settles the oldest bill first, or you can choose the bills and amounts yourself.', 'Use search to find a bill and see what is overdue.'],
  },
  expenses: {
    what: 'Day-to-day costs such as tea, fuel and repairs.',
    steps: ['Pick the category and the amount.', 'Choose where the money came from: the till, the bank or cash an owner is carrying. It leaves that place at the same moment.', 'The list below shows every expense, newest first.'],
    note: 'You cannot pay out more than the chosen place holds.',
  },
  custody: {
    what: 'Tracks cash an owner has taken from the till until it is banked, returned, spent or kept. This is how the system always knows who is holding which cash.',
    steps: ['Take: moves cash from the till to Yusuf or Hunaid.', 'Deposit: the owner banks it. The bank balance rises by itself, so nothing is entered twice.', 'Return puts it back in the till. Spend records a business cost paid from it.', 'Keep means the owner keeps it for personal use. It counts as a partner withdrawal.'],
    note: 'An owner cannot hand over more than he is carrying.',
  },
  dayclose: {
    what: 'The end-of-day count. Count the cash in the till, compare it with what the system expects and lock the day.',
    steps: ['Enter the counted amount. If it differs from the expected figure, a reason is required.', 'Closing locks that day\'s till entries.', 'An earlier day that was never closed shows in red until it is counted. An owner can close it.', 'A day with nothing to count can be closed without a count, with a reason. It is marked "Not counted".'],
    note: 'An owner can reopen a closed day to correct it.',
  },
  bank: {
    what: 'The bank ledger and the check against the bank statement. Bank entries come from sales, payments and cash deposits you already recorded, so you rarely type anything here.',
    steps: ['The ledger shows every entry with a running balance.', '"Import statement lines" loads the bank statement and matches it to the entries automatically.', 'Lines on the statement but not in our records, such as bank charges, can be recorded with one click.', '"Record a bank-only entry" is for something that happened only at the bank.'],
  },
  daily: {
    what: 'A day-by-day view of cash and bank: opening, money in, money out and closing for every date.',
    steps: ['Scroll the table to see how each day moved.', 'Pick a date to see its entries, including moves between the till and the owners.', 'The tracker shows whether each day was closed, short, over or not counted.'],
  },
  loans: {
    what: 'Loans the business has taken, what has been repaid and what is still owed.',
    steps: ['"Add a loan" records either monthly installments or one lump-sum repayment.', '"Repay or adjust" takes the payment from the bank or the till in one step.', 'The schedule shows which installments are paid and which are coming.'],
  },
  partners: {
    what: 'Money the partners take for personal use, and what they have paid back. It shows the balance each partner owes the business.',
    steps: ['Cash an owner chooses to keep on the Cash with owners page appears here automatically.', 'Use "Record a withdrawal or repayment" for anything else.', 'The list at the bottom has every entry.'],
  },
  reports: {
    what: 'The business seen from above, for any period you choose.',
    steps: ['Pick the dates at the top right. They apply to Summary and Period breakdown.', 'Summary and P&L: sales, purchases, expenses and the net result.', 'Period breakdown: where cash and bank money came from and went.', 'Ageing: what customers and suppliers owe, by how late it is. Pick an age to list the invoices.', 'Financial position: assets against liabilities today.'],
    note: 'Use "Print this report" on the Summary tab for a paper copy.',
  },
  planning: {
    what: 'Looking ahead: a profit forecast, actual results month by month and growth scenarios.',
    steps: ['Start with Assumptions: monthly sales, gross profit, growth, loan installment and partner withdrawals.', 'Forecast and Scenarios recalculate from those assumptions.', 'Actual results compares what really happened with the plan.'],
    note: 'These are estimates. They do not change any real figure in the books.',
  },
  setup: {
    what: 'The one-time start of the real books. Do the steps in order, once.',
    steps: ['1. Opening balances for the till, each owner and the bank.', '2 and 3. Customers who still owe you and suppliers you still owe.', '4. What each partner already owes the business.', '5. Loans are added on the Loans page.'],
    note: 'After the books are live, new money should go through the normal pages, not through Setup.',
  },
  accountant: {
    what: 'Your page for today: record today\'s sales and count the till at the end of the day.',
    steps: ['The top boxes show the shop till at the start of the day and what it should hold now.', 'Enter each sale in the form. "Received now" fills itself in as amount minus discount.', 'If a customer pays only part, the system asks you to record it as Credit.', 'Before you leave, count the cash, enter it under "End of day count" and close the day.'],
    note: 'You can add sales for today only. For anything older, ask an owner.',
  },
}

const KEY = (id) => 'guide:' + id
const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* storage may be blocked */ } }

/** A small, hideable "about this page" box. Open by default, remembers what each person hid. */
export default function PageGuide({ id }) {
  const g = GUIDES[id]
  const [hidden, setHidden] = useState(() => read(KEY(id)) === 'hidden' || read('guide:all') === 'hidden')
  if (!g) return null
  const hide = () => { write(KEY(id), 'hidden'); setHidden(true) }
  const show = () => { write(KEY(id), null); write('guide:all', null); setHidden(false) }
  const hideAll = () => { write('guide:all', 'hidden'); setHidden(true) }
  if (hidden) return <div className="pguide mini" data-noprint><button type="button" className="gbtn" onClick={show} aria-label="Show the guide for this page"><span className="gq">?</span> Page guide</button></div>
  return (
    <aside className="pguide" aria-label="Guide to this page" data-noprint>
      <div className="ghead"><span className="gq">?</span><b>About this page</b>
        <span className="gspace" />
        <button type="button" className="gbtn" onClick={hide}>Hide</button></div>
      <p className="gwhat">{g.what}</p>
      {g.steps && <ul>{g.steps.map((x) => <li key={x}>{x}</li>)}</ul>}
      {g.note && <p className="gnote">{g.note}</p>}
      <div className="gfoot"><button type="button" className="linkbtn" onClick={hideAll}>Hide the guide on every page</button><span className="muted"> You can bring it back with the "? Page guide" button.</span></div>
    </aside>
  )
}