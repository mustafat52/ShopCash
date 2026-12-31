# Shop Cash

Cash dashboard for the shop: one ledger, balances always calculated, installable on phones (PWA).
It needs a Supabase project to run: without the two keys the app shows a "not connected" page (the old local demo mode was removed).

## Who sees what
| | Desktop | Phone |
|---|---|---|
| Yusuf / Hunaid | everything, all actions | view only (no forms) |
| Accountant | today's sales register, shop till opening and closing totals, end of day count | same |

The accountant has no access to any table. The database lets him only add new entries for today (a sale, a payment taken from a customer, an expense), close today, and read today's register and till totals. He cannot edit or delete anything — not a sale, not a payment, not any other entry — and he cannot pay a supplier; supplier payments are made by an owner only. This is enforced in the database, not just hidden in the screen; a wrong entry is corrected by an owner.

## Go live in 6 steps

**1. Create the Supabase project.** supabase.com > New project (free plan is fine).

**2. Run the schema.** SQL Editor > New query > paste all of `supabase/schema.sql` > Run. It creates the tables, every rule (no negative balances, closed days locked, oldest-first allocation, role checks), security and live updates.

**3. Lock sign-ups (important).** Authentication > Providers > Email: turn **off** "Allow new users to sign up". Otherwise anyone with your public key could create an account.

**4. Create the three logins.** Authentication > Users > Add user > Create new user, tick "Auto Confirm User". Make one each for Yusuf, Hunaid and the accountant. Then open `supabase/02_set_roles.sql`, put in the three emails, and run it. (New users start as accountant, the lowest access, until you promote them.)

**5. Connect the app.** Project Settings > API: copy the Project URL and the `anon public` key. In Vercel, Project > Settings > Environment Variables add:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_TIMEZONE` (default `Asia/Dubai`; must match the `timezone` row in the Supabase `settings` table)

Never use the `service_role` key in the app.

**6. Deploy.** Push this folder to GitHub, import it in Vercel (Vite is detected), deploy. Redeploy after changing environment variables.

Then sign in as an owner and open **Setup** to enter the opening balances, the invoices and bills still outstanding, and what each partner already owes. Do this once. Add loans on the **Loans** screen.

**Upgrading or re-running the schema:** `schema.sql` is safe to run again on an existing database. It only adds what is missing and replaces the functions. On an existing database, run the numbered upgrade files once, in order — `supabase/03_party_profiles.sql` (customer/supplier profile details), then `supabase/04_employee_restrictions.sql` (accountant cannot edit or delete anything, and cannot pay suppliers) — or re-run the whole `schema.sql`, then deploy the app.

**Sample data (optional):** `supabase/seed_demo.sql` fills an empty database with sample entries so you can look around. `supabase/wipe_demo.sql` deletes all business entries (logins and settings stay) before you load real figures. Never run the wipe on real books.

## Install on a phone
Open the link on the phone. Android Chrome: menu > Install app. iPhone Safari: Share > Add to Home Screen. Offline it shows the last saved figures; nothing can be entered offline.

## Run locally
    npm install
    cp .env.example .env.local   # fill in the two keys, or leave it out for the demo
    npm run dev

## Day to day
- Sale: one entry (accountant or owner). Cash goes to the till, bank or card to the bank. Nothing is typed twice.
- Owner takes cash home: Cash with owners > took cash. Then deposited, returned, spent (with category) or kept. The bank side updates itself on a deposit.
- Bank page: paste the statement, press Import and match. Unmatched lines are recorded in one click.
- End of day: count the till. A difference needs a reason; the day then locks. An owner can reopen it.
- Click any customer or supplier name to open their profile: phone, email and one extra field (editable on desktop; renaming updates all their invoices/bills), totals, every invoice/bill and every payment.
- **Data Backup** (owner sidebar, in place of the old Planning tab): one click exports the entire system — every table, including cancelled records — as a single Excel file, one uniformly formatted sheet per table with a Summary sheet first. Owner only; the accountant cannot see or use it. The Planning screen code and its data are kept (reachable at `#/planning`) but it no longer has a sidebar tab.

## Good to know
- "Phone is view only" is a screen rule. The database does not know which device you use, so an owner logged in on a desktop browser can enter data. That is intended.
- The two owners are Yusuf and Hunaid in the ledger. Make sure Yusuf's login is the one promoted as owner-a in 02_set_roles.sql.
- `Customer receipt` on a bank statement line books the money but does not tick an invoice. For customer payments use Sales > Receive a payment.
- Money is in one currency (shown as AED).

## Screens, matched to the Excel sheets
| Screen | Replaces |
|---|---|
| Dashboard | Dashboard, Home, Financial Position summary |
| Action items | Action Items |
| Cash with owners, Partner withdrawals | Owner Withdrawals (and the new carried-cash tracking) |
| Sales (with search and totals) | Sales Register, Sales Search, Quick Receive |
| Purchases (with search and totals) | Purchase Register, Purchase Search, Quick Pay |
| Expenses | Expenses |
| Bank | Bank Register, statement matching |
| Daily cash flow | Daily Cash Flow, Daily Breakdown |
| Close the day | End of day count |
| Loans | Loans |
| Reports | Summary Report, Period Breakdown, Aging, Financial Position |
| Data Backup | Whole-system Excel export (owner only) |

## Differences from the Excel that are deliberate
- Bank figures come from the same entries as everything else, so there is no second entry.
- Balances are calculated, never typed.
- A day with a count difference needs a reason, and closing it locks that day's till entries.
- "Next 7 / 30 days" follows the Excel: items due from today onward. Overdue items are listed separately.
- Payments settle the oldest invoice first by default. Choose "I choose the invoices" to split by hand, as in the Excel.
- Expenses in profit and loss include bank charges.
