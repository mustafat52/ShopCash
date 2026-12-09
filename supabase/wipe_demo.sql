-- DANGER: deletes ALL business entries (sales, bills, cash movements, bank lines, loans, day closes, actuals,
-- partner openings). Keeps logins, roles and settings. Use it to clear sample data before you load the real figures.
-- There is no undo.
truncate public.allocations, public.loan_payments, public.statement_lines, public.closed_days, public.movements,
         public.invoices, public.bills, public.loans, public.partners, public.actuals restart identity cascade;
