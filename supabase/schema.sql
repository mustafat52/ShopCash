-- =====================================================================
-- Shop Cash: complete Supabase backend. Run this whole file once in
-- Supabase > SQL Editor > New query > Run.
--
-- Design
--   * One ledger (movements). Balances are calculated, never typed.
--   * Every write goes through a function below. Tables are read only for
--     logged in owners; nobody can write to a table directly.
--   * The accountant has no table access at all. He can only add new
--     entries for today (add_sale, acct_receive, acct_expense), close
--     today (close_day) and read today's register (accountant_view).
--     He cannot edit or delete anything, and he cannot pay a supplier.
--   * Rules (no negative balances, closed days locked, oldest-first
--     allocation, role checks) are enforced here, not in the browser.
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

do $$ begin create type public.user_role as enum ('owner', 'accountant'); exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------ tables
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role public.user_role not null default 'accountant'
);
create table if not exists public.settings (key text primary key, value text not null);
insert into public.settings(key, value) values ('timezone', 'Asia/Dubai'), ('statement_opening', '0') on conflict do nothing;

create table if not exists public.invoices (
  id bigint generated always as identity primary key,
  no text not null unique,
  date date not null,
  customer text not null,
  type text not null check (type in ('Cash','POS','Bank','Credit')),
  amount numeric(14,2) not null check (amount > 0),
  terms int not null default 0 check (terms >= 0),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create table if not exists public.bills (
  id bigint generated always as identity primary key,
  no text not null unique,
  date date not null,
  supplier text not null,
  amount numeric(14,2) not null check (amount > 0),
  terms int not null default 0 check (terms >= 0),
  pdc_date date,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Every movement of money. Internal accounts: till, ownerA, ownerB, bank.
create table if not exists public.movements (
  id bigint generated always as identity primary key,
  date date not null,
  from_acct text not null,
  to_acct text not null,
  amount numeric(14,2) not null check (amount > 0),
  kind text not null,
  note text not null default '',
  category text,
  by_name text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (from_acct <> to_acct),
  check (from_acct in ('till','ownerA','ownerB','bank','customer','supplier','expense','personal','equity','adjust','loan','other')),
  check (to_acct   in ('till','ownerA','ownerB','bank','customer','supplier','expense','personal','equity','adjust','loan','other'))
);
create index if not exists movements_date_idx on public.movements(date);
create index if not exists movements_from_idx on public.movements(from_acct);
create index if not exists movements_to_idx on public.movements(to_acct);

-- One payment can settle several invoices or bills.
create table if not exists public.allocations (
  id bigint generated always as identity primary key,
  movement_id bigint not null references public.movements(id) on delete cascade,
  invoice_id bigint references public.invoices(id),
  bill_id bigint references public.bills(id),
  amount numeric(14,2) not null check (amount > 0),
  check ((invoice_id is null) <> (bill_id is null))
);
create index if not exists alloc_inv_idx on public.allocations(invoice_id);
create index if not exists alloc_bill_idx on public.allocations(bill_id);

create table if not exists public.statement_lines (
  id bigint generated always as identity primary key,
  date date not null,
  descr text not null default '',
  money_in numeric(14,2) not null default 0,
  money_out numeric(14,2) not null default 0,
  movement_id bigint unique references public.movements(id)
);
create table if not exists public.closed_days (
  date date primary key,
  expected numeric(14,2) not null,
  counted numeric(14,2) not null,
  diff numeric(14,2) not null,
  reason text not null default '',
  closed_by text
);
create table if not exists public.loans (
  id bigint generated always as identity primary key,
  lender text not null,
  principal numeric(14,2) not null,
  installment numeric(14,2) not null,
  term int not null,
  first_due date not null
);
create table if not exists public.loan_payments (
  loan_id bigint not null references public.loans(id) on delete cascade,
  n int not null,
  date date not null,
  movement_id bigint references public.movements(id),
  primary key (loan_id, n)
);

-- ------------------------------------------------ v2: extra fields and tables (safe to re-run)
drop function if exists public.add_sale(date,text,text,text,numeric,int,numeric,text);
drop function if exists public.receive_payment(date,text,numeric,text);
drop function if exists public.add_bill(date,text,text,numeric,int,date);
drop function if exists public.pay_bills(date,text,numeric,text);
drop function if exists public.add_loan(text,numeric,numeric,int,date,int);
drop function if exists private.add_movement(date,text,text,numeric,text,text,text);

alter table public.invoices add column if not exists remarks text not null default '';
alter table public.invoices add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);
alter table public.invoices add column if not exists discount_date date;
alter table public.bills add column if not exists supplier_inv text not null default '';
alter table public.bills add column if not exists remarks text not null default '';
alter table public.bills add column if not exists discount numeric(14,2) not null default 0 check (discount >= 0);
alter table public.bills add column if not exists discount_date date;
alter table public.invoices add column if not exists voided_at timestamptz;
alter table public.invoices add column if not exists void_reason text;
alter table public.bills add column if not exists voided_at timestamptz;
alter table public.bills add column if not exists void_reason text;
alter table public.movements add column if not exists reversal_of bigint references public.movements(id);
alter table public.movements add column if not exists partner text check (partner in ('ownerA','ownerB'));
alter table public.movements add column if not exists method text;
alter table public.movements add column if not exists ref_loan bigint;
alter table public.loans add column if not exists kind text not null default 'installment' check (kind in ('installment','lump'));
alter table public.loans add column if not exists date_received date;
alter table public.loans add column if not exists contingent numeric(14,2) not null default 0;
alter table public.loans add column if not exists lump_due date;
alter table public.loans add column if not exists repaid_before numeric(14,2) not null default 0;

-- Amounts partners still owe the business (opening balance of draws not yet repaid)
create table if not exists public.partners (acct text primary key check (acct in ('ownerA','ownerB')), opening_due numeric(14,2) not null default 0);
insert into public.partners(acct) values ('ownerA'), ('ownerB') on conflict do nothing;
-- Actual monthly sales and gross profit (for the profit forecast)
create table if not exists public.actuals (month date primary key, sales numeric(14,2) not null, gross_profit numeric(14,2) not null);
insert into public.settings(key, value) values
  ('plan_start', to_char(date_trunc('year', now()), 'YYYY-MM-DD')), ('plan_start_loss', '0'), ('plan_installment', '0'), ('plan_term', '0'),
  ('plan_base_sales', '0'), ('plan_base_gp', '0'), ('plan_growth', '0.15'), ('plan_p1', '0'), ('plan_p2', '0'), ('plan_fixed', '0'),
  ('plan_g_cons', '0.12'), ('plan_g_target', '0.25'),
  ('liab_short', '0'), ('liab_long', '0'),
  ('fp_personal_note', ''), ('fp_personal_amount', '0'), ('fp_unrec_note', ''), ('fp_unrec_amount', '0')
on conflict do nothing;

-- ------------------------------------------------- private helpers
create or replace function private.shop_today() returns date language sql stable as $$
  select (now() at time zone coalesce((select value from public.settings where key = 'timezone'), 'UTC'))::date
$$;

create or replace function private.my_role() returns text language sql stable as $$
  select role::text from public.profiles where id = auth.uid()
$$;
create or replace function private.require_owner() returns void language plpgsql as $$
begin
  if coalesce(private.my_role(), '') <> 'owner' then raise exception 'Only an owner can do this.'; end if;
end $$;
create or replace function private.require_user() returns void language plpgsql as $$
begin
  if private.my_role() is null then raise exception 'Not signed in.'; end if;
end $$;

create or replace function private.acct_balance(p_acct text, p_upto date default null) returns numeric language sql stable as $$
  select round(coalesce(sum(case when to_acct = p_acct then amount else 0 end), 0)
             - coalesce(sum(case when from_acct = p_acct then amount else 0 end), 0), 2)
  from public.movements where p_upto is null or date <= p_upto
$$;

-- The one place a movement is created. Applies every guard.
create or replace view private.invoice_bal as
  select i.id, i.no, i.customer, i.date, (i.date + i.terms) as due, i.amount,
         coalesce(a.paid, 0) as paid, i.amount - coalesce(a.paid, 0) - i.discount as balance, i.discount
  from public.invoices i
  left join (select invoice_id, sum(amount) as paid from public.allocations where invoice_id is not null group by invoice_id) a on a.invoice_id = i.id
  where i.voided_at is null;

create or replace view private.bill_bal as
  select b.id, b.no, b.supplier, b.date, coalesce(b.pdc_date, b.date + b.terms) as due, b.amount,
         coalesce(a.paid, 0) as paid, b.amount - coalesce(a.paid, 0) - b.discount as balance, b.discount
  from public.bills b
  left join (select bill_id, sum(amount) as paid from public.allocations where bill_id is not null group by bill_id) a on a.bill_id = b.id
  where b.voided_at is null;

-- The one place a movement is created. Applies every guard.
create or replace function private.add_movement(
  p_date date, p_from text, p_to text, p_amount numeric, p_kind text, p_note text, p_category text default null,
  p_method text default null, p_partner text default null, p_ref_loan bigint default null
) returns bigint language plpgsql as $$
declare v_amount numeric := round(p_amount, 2); v_id bigint; v_have numeric; v_by text;
begin
  perform pg_advisory_xact_lock(727001);           -- one money entry at a time, so balances cannot race
  if v_amount is null or v_amount <= 0 then raise exception 'Enter an amount above zero.'; end if;
  if p_date is null then raise exception 'Pick a date.'; end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  if (p_from = 'till' or p_to = 'till') and exists (select 1 from public.closed_days where date = p_date) then
    raise exception 'That day is closed. An owner must reopen it first.';
  end if;
  if p_from in ('till','ownerA','ownerB','bank') and p_kind <> 'adjust' then   -- a count difference is a correction, never blocked
    v_have := private.acct_balance(p_from);
    if v_amount > v_have + 0.005 then
      raise exception '% only holds %. This would take it below zero.',
        case p_from when 'till' then 'Shop till' when 'ownerA' then 'Yusuf' when 'ownerB' then 'Hunaid' else 'Bank' end,
        to_char(v_have, 'FM999,999,990.00');
    end if;
  end if;
  select name into v_by from public.profiles where id = auth.uid();
  insert into public.movements(date, from_acct, to_acct, amount, kind, note, category, method, partner, ref_loan, by_name, created_by)
  values (p_date, p_from, p_to, v_amount, p_kind, coalesce(p_note, ''), p_category, p_method, p_partner, p_ref_loan, v_by, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ----------------------------------------------------- public API
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
$$;

-- One entry: the sale, and the money received if any. Owners and the accountant (today only).
create or replace function public.add_expense(p_date date, p_from text, p_amount numeric, p_category text, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Choose where the money came from.'; end if;
  if p_category not in ('Direct','Indirect','Miscellaneous','Daily') then raise exception 'Choose a category.'; end if;
  return private.add_movement(p_date, p_from, 'expense', p_amount, 'expense', coalesce(nullif(p_note, ''), p_category), p_category);
end $$;

-- kind: take | deposit | return | spend | keep | withdraw
-- Count the till, book any difference (reason required), lock the day.
create or replace function public.close_day(p_date date, p_counted numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp numeric; v_cnt numeric := round(p_counted, 2); v_diff numeric; v_name text;
begin
  perform private.require_user();
  if private.my_role() = 'accountant' and p_date <> private.shop_today() then raise exception 'You can close today only.'; end if;
  if p_date > private.shop_today() then raise exception 'You cannot close a future day.'; end if;
  if v_cnt is null then raise exception 'Enter the cash counted.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'This day is already closed.'; end if;
  v_exp := private.acct_balance('till', p_date);
  v_diff := round(v_cnt - v_exp, 2);
  if abs(v_diff) > 0.005 then
    if coalesce(trim(p_reason), '') = '' then raise exception 'The count differs from the system. Enter a reason.'; end if;
    if v_diff < 0 then perform private.add_movement(p_date, 'till', 'adjust', -v_diff, 'adjust', 'Count short: ' || p_reason);
    else perform private.add_movement(p_date, 'adjust', 'till', v_diff, 'adjust', 'Count over: ' || p_reason); end if;
  end if;
  select name into v_name from public.profiles where id = auth.uid();
  insert into public.closed_days(date, expected, counted, diff, reason, closed_by) values (p_date, v_exp, v_cnt, v_diff, coalesce(p_reason, ''), v_name);
  return jsonb_build_object('diff', v_diff);
end $$;


-- p_lines: [{"date":"2026-12-01","desc":"...","in":0,"out":12}, ...]
create or replace function public.import_statement(p_lines jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p_lines) loop
    if coalesce((x->>'in')::numeric, 0) = 0 and coalesce((x->>'out')::numeric, 0) = 0 then continue; end if;
    insert into public.statement_lines(date, descr, money_in, money_out)
    values ((x->>'date')::date, coalesce(x->>'desc', ''), coalesce((x->>'in')::numeric, 0), coalesce((x->>'out')::numeric, 0));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'No valid lines found. Use: date, description, money in, money out.'; end if;
  return n;
end $$;

create or replace function public.auto_match() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare l record; v_mid bigint; n int := 0;
begin
  perform private.require_owner();
  for l in select * from public.statement_lines where movement_id is null order by date, id loop
    v_mid := null;
    select m.id into v_mid from public.movements m
     where m.kind <> 'opening' and m.reversal_of is null and not exists (select 1 from public.movements r where r.reversal_of = m.id)
       and not exists (select 1 from public.statement_lines s where s.movement_id = m.id)
       and ((l.money_in > 0 and m.to_acct = 'bank' and abs(m.amount - l.money_in) < 0.005)
         or (l.money_out > 0 and m.from_acct = 'bank' and abs(m.amount - l.money_out) < 0.005))
       and abs(m.date - l.date) <= 3
     order by abs(m.date - l.date), m.id limit 1;
    if v_mid is not null then update public.statement_lines set movement_id = v_mid where id = l.id; n := n + 1; end if;
  end loop;
  return n;
end $$;

-- p_kind: charge | receipt | other
create or replace function public.record_from_line(p_line_id bigint, p_kind text) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.statement_lines; v_mid bigint;
begin
  perform private.require_owner();
  select * into l from public.statement_lines where id = p_line_id;
  if not found then raise exception 'Statement line not found.'; end if;
  if l.movement_id is not null then raise exception 'This line is already matched.'; end if;
  if p_kind = 'charge' then v_mid := private.add_movement(l.date, 'bank', 'expense', l.money_out, 'expense', l.descr, 'Indirect');
  elsif p_kind = 'receipt' then v_mid := private.add_movement(l.date, 'customer', 'bank', l.money_in, 'receipt', l.descr);
  else v_mid := private.add_movement(l.date, 'equity', 'bank', l.money_in, 'other', l.descr); end if;
  update public.statement_lines set movement_id = v_mid where id = p_line_id;
  return v_mid;
end $$;

-- What the accountant (and the phone-free owner view) needs: till totals and today's sales. Nothing else.
create or replace function public.accountant_view() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_t date := private.shop_today(); v_in numeric; v_out numeric;
begin
  perform private.require_user();
  select coalesce(sum(amount) filter (where to_acct = 'till'), 0), coalesce(sum(amount) filter (where from_acct = 'till'), 0)
    into v_in, v_out from public.movements where date = v_t;
  return jsonb_build_object(
    'date', v_t,
    'till', jsonb_build_object('opening', private.acct_balance('till', v_t - 1), 'inn', v_in, 'out', v_out, 'closing', private.acct_balance('till', v_t)),
    'nextInvoiceNo', (select coalesce(max(no::bigint) + 1, 1) from public.invoices where no ~ '^[0-9]{1,15}$'),
    'customers', coalesce((select jsonb_agg(distinct customer) from public.invoices), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'no', no, 'date', date, 'customer', customer, 'type', type,
                  'amount', amount, 'terms', terms, 'paid', paid, 'discount', discount, 'remarks', remarks) order by id desc)
                from (select i.id, i.no, i.date, i.customer, i.type, i.amount, i.terms, b.paid as paid, b.discount as discount, i.remarks from public.invoices i join private.invoice_bal b on b.id = i.id where i.date = v_t and i.voided_at is null) q), '[]'::jsonb),
    'unclosed', (select coalesce(jsonb_agg(to_char(g.d, 'YYYY-MM-DD') order by g.d), '[]'::jsonb) from generate_series(
                   greatest((select min(date) from public.movements where kind <> 'import'), private.shop_today() - 14)::timestamp, (private.shop_today() - 1)::timestamp, interval '1 day') g(d)
                 where exists (select 1 from public.movements where kind <> 'import') and not exists (select 1 from public.closed_days c where c.date = g.d::date)),
    'closed', (select jsonb_build_object('by', closed_by, 'expected', expected, 'counted', counted, 'diff', diff, 'uncounted', uncounted, 'reason', reason) from public.closed_days where date = v_t)
  );
end $$;

-- ------------------------------------------------ one-time setup (owner)
create or replace function public.setup_opening(p_date date, p_till numeric, p_bank numeric, p_stmt_open numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_by text;
begin
  perform private.require_owner();
  if exists (select 1 from public.movements where kind = 'opening') then raise exception 'Opening balances were already set.'; end if;
  select name into v_by from public.profiles where id = auth.uid();
  if coalesce(p_till, 0) > 0 then insert into public.movements(date, from_acct, to_acct, amount, kind, note, by_name, created_by) values (p_date, 'equity', 'till', round(p_till, 2), 'opening', 'Opening cash', v_by, auth.uid()); end if;
  if coalesce(p_bank, 0) > 0 then insert into public.movements(date, from_acct, to_acct, amount, kind, note, by_name, created_by) values (p_date, 'equity', 'bank', round(p_bank, 2), 'opening', 'Opening bank balance', v_by, auth.uid()); end if;
  update public.settings set value = coalesce(p_stmt_open, 0)::text where key = 'statement_opening';
end $$;

-- Only what is still outstanding. [{"no","date","customer","amount","terms"}]
create or replace function public.import_open_invoices(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.invoices where no = x->>'no') then raise exception 'Invoice % already exists.', x->>'no'; end if;
    insert into public.invoices(no, date, customer, type, amount, terms, created_by)
    values (x->>'no', (x->>'date')::date, x->>'customer', 'Credit', round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.import_open_bills(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.bills where no = x->>'no') then raise exception 'Bill % already exists.', x->>'no'; end if;
    insert into public.bills(no, date, supplier, amount, terms, pdc_date, created_by)
    values (x->>'no', (x->>'date')::date, x->>'supplier', round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), nullif(x->>'pdc', '')::date, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------- v2 public API (replaces the earlier versions)
-- One entry: the sale, and the money received if any. Owners and the accountant (today only).
create or replace function public.add_sale(
  p_date date, p_no text, p_customer text, p_type text, p_amount numeric, p_terms int, p_received numeric, p_mode text,
  p_remarks text default '', p_discount numeric default 0, p_method text default null
) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_mid bigint; v_rec numeric := round(coalesce(p_received, 0), 2); v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
begin
  perform private.require_user();
  if private.my_role() = 'accountant' and p_date <> private.shop_today() then raise exception 'You can record sales for today only.'; end if;
  if coalesce(trim(p_customer), '') = '' then raise exception 'Enter a customer name.'; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if p_type not in ('Cash','POS','Credit') then raise exception 'Choose a sale type.'; end if;
  if v_disc < 0 or v_rec < 0 then raise exception 'Amounts cannot be negative.'; end if;
  if v_rec + v_disc > v_amt + 0.005 then raise exception 'Amount received plus discount is more than the sale amount.'; end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'That day is closed. An owner must reopen it first.'; end if;
  if exists (select 1 from public.invoices where no = trim(p_no)) then raise exception 'Invoice % already exists.', p_no; end if;
  insert into public.invoices(no, date, customer, type, amount, terms, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, trim(p_customer), p_type, v_amt, case when p_type = 'Credit' then coalesce(p_terms, 0) else 0 end,
          coalesce(p_remarks, ''), v_disc, case when v_disc > 0 then p_date end, auth.uid())
  returning id into v_id;
  if v_rec > 0.005 then
    v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_rec, 'receipt',
                                  p_type || ' sale ' || trim(p_no) || ', ' || trim(p_customer), null,
                                  coalesce(p_method, case when p_type = 'POS' then 'POS' when p_mode = 'Bank' then 'Transfer' end));
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, v_id, v_rec);
  end if;
  return v_id;
end $$;

create or replace function public.receive_payment(p_date date, p_customer text, p_amount numeric, p_mode text, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_left numeric := round(p_amount, 2); v_owed numeric; v_mid bigint; r record; v_use numeric;
begin
  perform private.require_owner();
  select coalesce(sum(balance), 0) into v_owed from private.invoice_bal where customer = p_customer and balance > 0.005;
  if v_owed <= 0.005 then raise exception 'Nothing to allocate this payment to.'; end if;
  if v_left > v_owed + 0.005 then raise exception 'The customer only owes %. Lower the amount.', to_char(v_owed, 'FM999,999,990.00'); end if;
  v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_left, 'receipt', 'Payment from ' || p_customer, null,
                                case when p_mode = 'Bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, balance from private.invoice_bal where customer = p_customer and balance > 0.005 order by due, id loop
    exit when v_left <= 0.005;
    v_use := least(v_left, r.balance);
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, r.id, v_use);
    v_left := round(v_left - v_use, 2);
  end loop;
  return v_mid;
end $$;

-- You choose how much goes to each invoice. p_lines: [{"id": 12, "amount": 500}, ...]
create or replace function public.receive_payment_manual(p_date date, p_customer text, p_mode text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  perform private.require_owner();
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.invoice_bal where id = r.id and customer = p_customer;
    if v_bal is null then raise exception 'An invoice does not belong to this customer.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the invoice balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one invoice.'; end if;
  v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_total, 'receipt', 'Payment from ' || p_customer, null,
                                case when p_mode = 'Bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

create or replace function public.add_bill(p_date date, p_no text, p_supplier text, p_amount numeric, p_terms int, p_pdc date,
  p_supplier_inv text default '', p_remarks text default '', p_discount numeric default 0)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_disc numeric := round(coalesce(p_discount, 0), 2);
begin
  perform private.require_owner();
  if coalesce(trim(p_supplier), '') = '' then raise exception 'Enter a supplier name.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the bill amount.'; end if;
  if v_disc < 0 or v_disc > p_amount then raise exception 'The discount cannot be more than the bill amount.'; end if;
  if exists (select 1 from public.bills where no = trim(p_no)) then raise exception 'Bill % already exists.', p_no; end if;
  insert into public.bills(no, date, supplier, amount, terms, pdc_date, supplier_inv, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, trim(p_supplier), round(p_amount, 2), coalesce(p_terms, 0), p_pdc, coalesce(p_supplier_inv, ''), coalesce(p_remarks, ''),
          v_disc, case when v_disc > 0 then p_date end, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.pay_bills(p_date date, p_supplier text, p_amount numeric, p_from text, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_left numeric := round(p_amount, 2); v_owed numeric; v_mid bigint; r record; v_use numeric;
begin
  perform private.require_owner();
  if p_from not in ('till','bank') then raise exception 'Pay from the till or the bank.'; end if;
  select coalesce(sum(balance), 0) into v_owed from private.bill_bal where supplier = p_supplier and balance > 0.005;
  if v_owed <= 0.005 then raise exception 'Nothing to allocate this payment to.'; end if;
  if v_left > v_owed + 0.005 then raise exception 'You only owe % to this supplier. Lower the amount.', to_char(v_owed, 'FM999,999,990.00'); end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_left, 'payment', 'Payment to ' || p_supplier, null, case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, balance from private.bill_bal where supplier = p_supplier and balance > 0.005 order by due, id loop
    exit when v_left <= 0.005;
    v_use := least(v_left, r.balance);
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, v_use);
    v_left := round(v_left - v_use, 2);
  end loop;
  return v_mid;
end $$;

create or replace function public.pay_bills_manual(p_date date, p_supplier text, p_from text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  perform private.require_owner();
  if p_from not in ('till','bank') then raise exception 'Pay from the till or the bank.'; end if;
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.bill_bal where id = r.id and private.canon_name('supplier', supplier) = private.canon_name('supplier', p_supplier);
    if v_bal is null then raise exception 'A bill does not belong to this supplier.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the bill balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one bill.'; end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_total, 'payment', 'Payment to ' || p_supplier, null, case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

-- Discount given to a customer (p_kind 'invoice') or received from a supplier (p_kind 'bill'). Set to 0 to remove.
create or replace function public.add_expense(p_date date, p_from text, p_amount numeric, p_category text, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Choose where the money came from.'; end if;
  if p_category not in ('Direct','Indirect','Miscellaneous','Daily') then raise exception 'Choose a category.'; end if;
  return private.add_movement(p_date, p_from, 'expense', p_amount, 'expense', coalesce(nullif(p_note, ''), p_category), p_category);
end $$;

-- kind: take | deposit | return | spend | keep | withdraw
-- Count the till, book any difference (reason required), lock the day.
create or replace function public.close_day(p_date date, p_counted numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp numeric; v_cnt numeric := round(p_counted, 2); v_diff numeric; v_name text;
begin
  perform private.require_user();
  if private.my_role() = 'accountant' and p_date <> private.shop_today() then raise exception 'You can close today only.'; end if;
  if p_date > private.shop_today() then raise exception 'You cannot close a future day.'; end if;
  if v_cnt is null then raise exception 'Enter the cash counted.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'This day is already closed.'; end if;
  v_exp := private.acct_balance('till', p_date);
  v_diff := round(v_cnt - v_exp, 2);
  if abs(v_diff) > 0.005 then
    if coalesce(trim(p_reason), '') = '' then raise exception 'The count differs from the system. Enter a reason.'; end if;
    if v_diff < 0 then perform private.add_movement(p_date, 'till', 'adjust', -v_diff, 'adjust', 'Count short: ' || p_reason);
    else perform private.add_movement(p_date, 'adjust', 'till', v_diff, 'adjust', 'Count over: ' || p_reason); end if;
  end if;
  select name into v_name from public.profiles where id = auth.uid();
  insert into public.closed_days(date, expected, counted, diff, reason, closed_by) values (p_date, v_exp, v_cnt, v_diff, coalesce(p_reason, ''), v_name);
  return jsonb_build_object('diff', v_diff);
end $$;


-- p_lines: [{"date":"2026-12-01","desc":"...","in":0,"out":12}, ...]
create or replace function public.import_statement(p_lines jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p_lines) loop
    if coalesce((x->>'in')::numeric, 0) = 0 and coalesce((x->>'out')::numeric, 0) = 0 then continue; end if;
    insert into public.statement_lines(date, descr, money_in, money_out)
    values ((x->>'date')::date, coalesce(x->>'desc', ''), coalesce((x->>'in')::numeric, 0), coalesce((x->>'out')::numeric, 0));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'No valid lines found. Use: date, description, money in, money out.'; end if;
  return n;
end $$;

create or replace function public.auto_match() returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare l record; v_mid bigint; n int := 0;
begin
  perform private.require_owner();
  for l in select * from public.statement_lines where movement_id is null order by date, id loop
    v_mid := null;
    select m.id into v_mid from public.movements m
     where m.kind <> 'opening' and m.reversal_of is null and not exists (select 1 from public.movements r where r.reversal_of = m.id)
       and not exists (select 1 from public.statement_lines s where s.movement_id = m.id)
       and ((l.money_in > 0 and m.to_acct = 'bank' and abs(m.amount - l.money_in) < 0.005)
         or (l.money_out > 0 and m.from_acct = 'bank' and abs(m.amount - l.money_out) < 0.005))
       and abs(m.date - l.date) <= 3
     order by abs(m.date - l.date), m.id limit 1;
    if v_mid is not null then update public.statement_lines set movement_id = v_mid where id = l.id; n := n + 1; end if;
  end loop;
  return n;
end $$;

-- p_kind: charge | receipt | other
create or replace function public.record_from_line(p_line_id bigint, p_kind text) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.statement_lines; v_mid bigint;
begin
  perform private.require_owner();
  select * into l from public.statement_lines where id = p_line_id;
  if not found then raise exception 'Statement line not found.'; end if;
  if l.movement_id is not null then raise exception 'This line is already matched.'; end if;
  if p_kind = 'charge' then v_mid := private.add_movement(l.date, 'bank', 'expense', l.money_out, 'expense', l.descr, 'Indirect');
  elsif p_kind = 'receipt' then v_mid := private.add_movement(l.date, 'customer', 'bank', l.money_in, 'receipt', l.descr);
  else v_mid := private.add_movement(l.date, 'equity', 'bank', l.money_in, 'other', l.descr); end if;
  update public.statement_lines set movement_id = v_mid where id = p_line_id;
  return v_mid;
end $$;

-- What the accountant (and the phone-free owner view) needs: till totals and today's sales. Nothing else.
create or replace function public.accountant_view() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_t date := private.shop_today(); v_in numeric; v_out numeric;
begin
  perform private.require_user();
  select coalesce(sum(amount) filter (where to_acct = 'till'), 0), coalesce(sum(amount) filter (where from_acct = 'till'), 0)
    into v_in, v_out from public.movements where date = v_t;
  return jsonb_build_object(
    'date', v_t,
    'till', jsonb_build_object('opening', private.acct_balance('till', v_t - 1), 'inn', v_in, 'out', v_out, 'closing', private.acct_balance('till', v_t)),
    'nextInvoiceNo', (select coalesce(max(no::bigint) + 1, 1) from public.invoices where no ~ '^[0-9]{1,15}$'),
    'customers', coalesce((select jsonb_agg(distinct customer) from public.invoices), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'no', no, 'date', date, 'customer', customer, 'type', type,
                  'amount', amount, 'terms', terms, 'paid', paid, 'discount', discount, 'remarks', remarks) order by id desc)
                from (select i.id, i.no, i.date, i.customer, i.type, i.amount, i.terms, b.paid as paid, b.discount as discount, i.remarks from public.invoices i join private.invoice_bal b on b.id = i.id where i.date = v_t and i.voided_at is null) q), '[]'::jsonb),
    'openInvoices', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'no', b.no, 'customer', b.customer, 'date', b.date, 'due', b.due, 'amount', b.amount, 'discount', b.discount, 'balance', b.balance) order by b.date, b.id)
                from private.invoice_bal b where b.balance > 0.005), '[]'::jsonb),
    'openBills', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'no', b.no, 'supplier', b.supplier, 'date', b.date, 'due', b.due, 'amount', b.amount, 'discount', b.discount, 'balance', b.balance) order by b.date, b.id)
                from private.bill_bal b where b.balance > 0.005), '[]'::jsonb),
    'suppliers', coalesce((select jsonb_agg(distinct supplier) from public.bills where voided_at is null), '[]'::jsonb),
    'todayLog', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'note', m.note, 'amount', m.amount, 'from', m.from_acct, 'to', m.to_acct, 'method', m.method) order by m.id)
                from public.movements m where m.date = v_t and m.reversal_of is null
                  and not exists (select 1 from public.movements r where r.reversal_of = m.id)
                  and ((m.kind = 'receipt' and m.note like 'Payment from%') or m.kind = 'payment' or m.kind = 'expense')), '[]'::jsonb),
    'unclosed', (select coalesce(jsonb_agg(to_char(g.d, 'YYYY-MM-DD') order by g.d), '[]'::jsonb) from generate_series(
                   greatest((select min(date) from public.movements where kind <> 'import'), private.shop_today() - 14)::timestamp, (private.shop_today() - 1)::timestamp, interval '1 day') g(d)
                 where exists (select 1 from public.movements where kind <> 'import') and not exists (select 1 from public.closed_days c where c.date = g.d::date)),
    'closed', (select jsonb_build_object('by', closed_by, 'expected', expected, 'counted', counted, 'diff', diff, 'uncounted', uncounted, 'reason', reason) from public.closed_days where date = v_t)
  );
end $$;

-- ------------------------------------------------ one-time setup (owner)
create or replace function public.setup_opening(p_date date, p_till numeric, p_bank numeric, p_stmt_open numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_by text;
begin
  perform private.require_owner();
  if exists (select 1 from public.movements where kind = 'opening') then raise exception 'Opening balances were already set.'; end if;
  select name into v_by from public.profiles where id = auth.uid();
  if coalesce(p_till, 0) > 0 then insert into public.movements(date, from_acct, to_acct, amount, kind, note, by_name, created_by) values (p_date, 'equity', 'till', round(p_till, 2), 'opening', 'Opening cash', v_by, auth.uid()); end if;
  if coalesce(p_bank, 0) > 0 then insert into public.movements(date, from_acct, to_acct, amount, kind, note, by_name, created_by) values (p_date, 'equity', 'bank', round(p_bank, 2), 'opening', 'Opening bank balance', v_by, auth.uid()); end if;
  update public.settings set value = coalesce(p_stmt_open, 0)::text where key = 'statement_opening';
end $$;

-- Only what is still outstanding. [{"no","date","customer","amount","terms"}]
create or replace function public.import_open_invoices(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.invoices where no = x->>'no') then raise exception 'Invoice % already exists.', x->>'no'; end if;
    insert into public.invoices(no, date, customer, type, amount, terms, created_by)
    values (x->>'no', (x->>'date')::date, x->>'customer', 'Credit', round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.import_open_bills(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.bills where no = x->>'no') then raise exception 'Bill % already exists.', x->>'no'; end if;
    insert into public.bills(no, date, supplier, amount, terms, pdc_date, created_by)
    values (x->>'no', (x->>'date')::date, x->>'supplier', round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), nullif(x->>'pdc', '')::date, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------- v2 public API (replaces the earlier versions)
-- One entry: the sale, and the money received if any. Owners and the accountant (today only).
create or replace function public.add_sale(
  p_date date, p_no text, p_customer text, p_type text, p_amount numeric, p_terms int, p_received numeric, p_mode text,
  p_remarks text default '', p_discount numeric default 0, p_method text default null
) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_mid bigint; v_rec numeric := round(coalesce(p_received, 0), 2); v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
begin
  perform private.require_user();
  if private.my_role() = 'accountant' and p_date <> private.shop_today() then raise exception 'You can record sales for today only.'; end if;
  if coalesce(trim(p_customer), '') = '' then raise exception 'Enter a customer name.'; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if p_type not in ('Cash','POS','Credit') then raise exception 'Choose a sale type.'; end if;
  if v_disc < 0 or v_rec < 0 then raise exception 'Amounts cannot be negative.'; end if;
  if v_rec + v_disc > v_amt + 0.005 then raise exception 'Amount received plus discount is more than the sale amount.'; end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'That day is closed. An owner must reopen it first.'; end if;
  if exists (select 1 from public.invoices where no = trim(p_no)) then raise exception 'Invoice % already exists.', p_no; end if;
  insert into public.invoices(no, date, customer, type, amount, terms, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, trim(p_customer), p_type, v_amt, case when p_type = 'Credit' then coalesce(p_terms, 0) else 0 end,
          coalesce(p_remarks, ''), v_disc, case when v_disc > 0 then p_date end, auth.uid())
  returning id into v_id;
  if v_rec > 0.005 then
    v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_rec, 'receipt',
                                  p_type || ' sale ' || trim(p_no) || ', ' || trim(p_customer), null,
                                  coalesce(p_method, case when p_type = 'POS' then 'POS' when p_mode = 'Bank' then 'Transfer' end));
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, v_id, v_rec);
  end if;
  return v_id;
end $$;

create or replace function public.receive_payment(p_date date, p_customer text, p_amount numeric, p_mode text, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_left numeric := round(p_amount, 2); v_owed numeric; v_mid bigint; r record; v_use numeric;
begin
  perform private.require_owner();
  select coalesce(sum(balance), 0) into v_owed from private.invoice_bal where customer = p_customer and balance > 0.005;
  if v_owed <= 0.005 then raise exception 'Nothing to allocate this payment to.'; end if;
  if v_left > v_owed + 0.005 then raise exception 'The customer only owes %. Lower the amount.', to_char(v_owed, 'FM999,999,990.00'); end if;
  v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_left, 'receipt', 'Payment from ' || p_customer, null,
                                case when p_mode = 'Bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, balance from private.invoice_bal where customer = p_customer and balance > 0.005 order by due, id loop
    exit when v_left <= 0.005;
    v_use := least(v_left, r.balance);
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, r.id, v_use);
    v_left := round(v_left - v_use, 2);
  end loop;
  return v_mid;
end $$;

-- You choose how much goes to each invoice. p_lines: [{"id": 12, "amount": 500}, ...]
create or replace function public.receive_payment_manual(p_date date, p_customer text, p_mode text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  perform private.require_owner();
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.invoice_bal where id = r.id and customer = p_customer;
    if v_bal is null then raise exception 'An invoice does not belong to this customer.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the invoice balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one invoice.'; end if;
  v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_total, 'receipt', 'Payment from ' || p_customer, null,
                                case when p_mode = 'Bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

create or replace function public.add_bill(p_date date, p_no text, p_supplier text, p_amount numeric, p_terms int, p_pdc date,
  p_supplier_inv text default '', p_remarks text default '', p_discount numeric default 0)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_disc numeric := round(coalesce(p_discount, 0), 2);
begin
  perform private.require_owner();
  if coalesce(trim(p_supplier), '') = '' then raise exception 'Enter a supplier name.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the bill amount.'; end if;
  if v_disc < 0 or v_disc > p_amount then raise exception 'The discount cannot be more than the bill amount.'; end if;
  if exists (select 1 from public.bills where no = trim(p_no)) then raise exception 'Bill % already exists.', p_no; end if;
  insert into public.bills(no, date, supplier, amount, terms, pdc_date, supplier_inv, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, trim(p_supplier), round(p_amount, 2), coalesce(p_terms, 0), p_pdc, coalesce(p_supplier_inv, ''), coalesce(p_remarks, ''),
          v_disc, case when v_disc > 0 then p_date end, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.pay_bills(p_date date, p_supplier text, p_amount numeric, p_from text, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_left numeric := round(p_amount, 2); v_owed numeric; v_mid bigint; r record; v_use numeric;
begin
  perform private.require_owner();
  if p_from not in ('till','bank') then raise exception 'Pay from the till or the bank.'; end if;
  select coalesce(sum(balance), 0) into v_owed from private.bill_bal where supplier = p_supplier and balance > 0.005;
  if v_owed <= 0.005 then raise exception 'Nothing to allocate this payment to.'; end if;
  if v_left > v_owed + 0.005 then raise exception 'You only owe % to this supplier. Lower the amount.', to_char(v_owed, 'FM999,999,990.00'); end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_left, 'payment', 'Payment to ' || p_supplier, null, case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, balance from private.bill_bal where supplier = p_supplier and balance > 0.005 order by due, id loop
    exit when v_left <= 0.005;
    v_use := least(v_left, r.balance);
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, v_use);
    v_left := round(v_left - v_use, 2);
  end loop;
  return v_mid;
end $$;

create or replace function public.pay_bills_manual(p_date date, p_supplier text, p_from text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  perform private.require_owner();
  if p_from not in ('till','bank') then raise exception 'Pay from the till or the bank.'; end if;
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.bill_bal where id = r.id and private.canon_name('supplier', supplier) = private.canon_name('supplier', p_supplier);
    if v_bal is null then raise exception 'A bill does not belong to this supplier.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the bill balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one bill.'; end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_total, 'payment', 'Payment to ' || p_supplier, null, case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

-- Discount given to a customer (p_kind 'invoice') or received from a supplier (p_kind 'bill'). Set to 0 to remove.
create or replace function public.set_discount(p_kind text, p_id bigint, p_amount numeric, p_date date default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_amt numeric := round(coalesce(p_amount, 0), 2); v_amount numeric; v_paid numeric; v_old numeric;
begin
  perform private.require_owner();
  if v_amt < 0 then raise exception 'The discount cannot be negative.'; end if;
  -- A discount is only for settling what is still owed. It cannot be added to a settled item or reduced afterwards.
  if p_kind = 'invoice' then
    select b.amount, b.paid, i.discount into v_amount, v_paid, v_old from private.invoice_bal b join public.invoices i on i.id = b.id where b.id = p_id;
    if not found then raise exception 'Invoice not found.'; end if;
    if v_amount - v_paid - v_old <= 0.005 then raise exception 'This invoice is already settled, so its discount cannot be changed.'; end if;
    if v_amt < v_old - 0.005 then raise exception 'A discount that was already given cannot be reduced.'; end if;
    if v_amt > v_amount - v_paid + 0.005 then raise exception 'The discount is more than what is still owed on this invoice.'; end if;
    update public.invoices set discount = v_amt, discount_date = case when v_amt > 0 then coalesce(p_date, private.shop_today()) end where id = p_id;
    perform private.log_activity('Discount given', 'Invoice ' || (select no from public.invoices where id = p_id), v_amt);
  elsif p_kind = 'bill' then
    select b.amount, b.paid, i.discount into v_amount, v_paid, v_old from private.bill_bal b join public.bills i on i.id = b.id where b.id = p_id;
    if not found then raise exception 'Bill not found.'; end if;
    if v_amount - v_paid - v_old <= 0.005 then raise exception 'This bill is already settled, so its discount cannot be changed.'; end if;
    if v_amt < v_old - 0.005 then raise exception 'A discount that was already received cannot be reduced.'; end if;
    if v_amt > v_amount - v_paid + 0.005 then raise exception 'The discount is more than what is still owed on this bill.'; end if;
    update public.bills set discount = v_amt, discount_date = case when v_amt > 0 then coalesce(p_date, private.shop_today()) end where id = p_id;
    perform private.log_activity('Discount received', 'Bill ' || (select no from public.bills where id = p_id), v_amt);
  else raise exception 'Unknown discount type.'; end if;
end $$;

create or replace function public.add_expense(p_date date, p_from text, p_amount numeric, p_category text, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Choose where the money came from.'; end if;
  if p_category not in ('Direct','Indirect','Miscellaneous','Daily') then raise exception 'Choose a category.'; end if;
  return private.add_movement(p_date, p_from, 'expense', p_amount, 'expense', coalesce(nullif(p_note, ''), p_category), p_category,
                              case when p_from = 'bank' then 'Transfer' end);
end $$;

-- kind: take | deposit | return | spend | keep | withdraw
create or replace function public.move_cash(p_date date, p_kind text, p_owner text, p_amount numeric, p_note text, p_category text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_from text; v_to text; v_label text; v_name text;
begin
  perform private.require_owner();
  if p_kind <> 'withdraw' and p_owner not in ('ownerA','ownerB') then raise exception 'Choose an owner.'; end if;
  v_name := case p_owner when 'ownerA' then 'Yusuf' else 'Hunaid' end;
  case p_kind
    when 'take'     then v_from := 'till';    v_to := p_owner;   v_label := v_name || ' took cash';
    when 'deposit'  then v_from := p_owner;   v_to := 'bank';    v_label := v_name || ' cash deposit';
    when 'return'   then v_from := p_owner;   v_to := 'till';    v_label := v_name || ' returned cash to till';
    when 'spend'    then v_from := p_owner;   v_to := 'expense'; v_label := v_name || ' spent on business';
    when 'keep'     then v_from := p_owner;   v_to := 'personal'; v_label := v_name || ' kept personally';
    when 'withdraw' then v_from := 'bank';    v_to := 'till';    v_label := 'Cash withdrawal for till';
    else raise exception 'Unknown cash movement.';
  end case;
  return private.add_movement(p_date, v_from, v_to, p_amount, p_kind,
    case when coalesce(p_note, '') <> '' then v_label || ': ' || p_note else v_label end,
    case when p_kind = 'spend' then coalesce(nullif(p_category, ''), 'Miscellaneous') end,
    null, case when p_kind = 'keep' then p_owner end);
end $$;

-- Partner draws and repayments. p_kind: withdraw | repay. p_source: till | bank | carried (cash the partner is carrying).
create or replace function public.partner_move(p_date date, p_kind text, p_partner text, p_amount numeric, p_source text, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_name text := case p_partner when 'ownerA' then 'Yusuf' else 'Hunaid' end; v_acct text;
begin
  perform private.require_owner();
  if p_partner not in ('ownerA','ownerB') then raise exception 'Choose a partner.'; end if;
  if p_source not in ('till','bank','carried') then raise exception 'Choose cash, bank or carried cash.'; end if;
  v_acct := case when p_source = 'carried' then p_partner else p_source end;
  if p_kind = 'withdraw' then
    return private.add_movement(p_date, v_acct, 'personal', p_amount, 'draw', v_name || ' withdrawal' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end,
                                null, case when v_acct = 'bank' then 'Transfer' end, p_partner);
  elsif p_kind = 'repay' then
    return private.add_movement(p_date, 'personal', v_acct, p_amount, 'repay', v_name || ' repayment' || case when coalesce(p_note, '') <> '' then ': ' || p_note else '' end,
                                null, case when v_acct = 'bank' then 'Transfer' end, p_partner);
  else raise exception 'Unknown partner entry.'; end if;
end $$;

create or replace function public.set_partner_opening(p_partner text, p_amount numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if p_amount < 0 then raise exception 'Enter zero or more.'; end if;
  update public.partners set opening_due = round(p_amount, 2) where acct = p_partner;
  if not found then raise exception 'Choose a partner.'; end if;
end $$;

-- A bank-only entry that no sale, payment or deposit created. p_type: charge | in | out. p_method: Transfer | Cheque.
create or replace function public.add_bank_entry(p_date date, p_type text, p_party text, p_amount numeric, p_note text, p_method text default 'Transfer')
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_text text := trim(concat_ws(', ', nullif(trim(p_party), ''), nullif(trim(p_note), '')));
begin
  perform private.require_owner();
  if p_method not in ('Transfer','Cheque') then raise exception 'Choose transfer or cheque.'; end if;
  if p_type = 'charge' then return private.add_movement(p_date, 'bank', 'expense', p_amount, 'expense', coalesce(nullif(v_text, ''), 'Bank charge'), 'Indirect', p_method);
  elsif p_type = 'in' then return private.add_movement(p_date, 'equity', 'bank', p_amount, 'bank_in', coalesce(nullif(v_text, ''), 'Bank deposit'), null, p_method);
  elsif p_type = 'out' then return private.add_movement(p_date, 'bank', 'other', p_amount, 'bank_out', coalesce(nullif(v_text, ''), 'Bank payment'), null, p_method);
  else raise exception 'Choose charge, money in or money out.'; end if;
end $$;

-- Loans. kind 'installment' (monthly schedule) or 'lump' (one repayment, possibly in parts).
create or replace function public.add_loan(p_lender text, p_principal numeric, p_installment numeric, p_term int, p_first_due date, p_paid int,
  p_kind text default 'installment', p_date_received date default null, p_receive_to text default null, p_lump_due date default null,
  p_contingent numeric default 0, p_repaid_before numeric default 0)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; k int;
begin
  perform private.require_owner();
  if coalesce(trim(p_lender), '') = '' then raise exception 'Enter the lender.'; end if;
  if p_kind = 'installment' and (coalesce(p_term, 0) < 1 or coalesce(p_installment, 0) <= 0 or p_first_due is null) then raise exception 'Enter the installment, number of installments and first due date.'; end if;
  if p_kind = 'lump' and coalesce(p_principal, 0) <= 0 then raise exception 'Enter the loan amount.'; end if;
  if p_kind not in ('installment','lump') then raise exception 'Unknown loan type.'; end if;
  insert into public.loans(lender, principal, installment, term, first_due, kind, date_received, contingent, lump_due, repaid_before)
  values (trim(p_lender), coalesce(p_principal, 0), coalesce(p_installment, 0), case when p_kind = 'lump' then 0 else p_term end,
          coalesce(p_first_due, p_lump_due, private.shop_today()), p_kind, p_date_received, coalesce(p_contingent, 0), p_lump_due, coalesce(p_repaid_before, 0))
  returning id into v_id;
  if p_kind = 'installment' then
    for k in 1..least(coalesce(p_paid, 0), p_term) loop
      insert into public.loan_payments(loan_id, n, date, movement_id) values (v_id, k, (p_first_due + make_interval(months => k - 1))::date, null);
    end loop;
  end if;
  if p_receive_to in ('bank','till') and p_date_received is not null and p_principal > 0 then   -- the loan money arriving
    perform private.add_movement(p_date_received, 'loan', p_receive_to, p_principal, 'loan_in', 'Loan received from ' || trim(p_lender), null,
                                 case when p_receive_to = 'bank' then 'Transfer' end, null, v_id);
  end if;
  return v_id;
end $$;

create or replace function public.pay_installment(p_loan_id bigint, p_n int, p_from text, p_date date)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans; v_mid bigint;
begin
  perform private.require_owner();
  select * into l from public.loans where id = p_loan_id;
  if not found then raise exception 'Loan not found.'; end if;
  if l.kind <> 'installment' then raise exception 'This loan is repaid in one amount. Use Repay.'; end if;
  if p_n < 1 or p_n > l.term then raise exception 'No such installment.'; end if;
  if exists (select 1 from public.loan_payments where loan_id = p_loan_id and n = p_n) then raise exception 'Already paid.'; end if;
  if p_from not in ('bank','till') then raise exception 'Pay from the bank or the till.'; end if;
  v_mid := private.add_movement(p_date, p_from, 'loan', l.installment, 'loan', l.lender || ', installment ' || p_n, null, case when p_from = 'bank' then 'Transfer' end, null, p_loan_id);
  insert into public.loan_payments(loan_id, n, date, movement_id) values (p_loan_id, p_n, p_date, v_mid);
  return v_mid;
end $$;

-- Repay (all or part of) a lump-sum loan.
create or replace function public.repay_loan(p_loan_id bigint, p_amount numeric, p_from text, p_date date)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans; v_repaid numeric;
begin
  perform private.require_owner();
  select * into l from public.loans where id = p_loan_id;
  if not found then raise exception 'Loan not found.'; end if;
  if l.kind <> 'lump' then raise exception 'This loan is repaid by installments.'; end if;
  if p_from not in ('bank','till') then raise exception 'Pay from the bank or the till.'; end if;
  select coalesce(sum(amount), 0) into v_repaid from public.movements m where ref_loan = p_loan_id and kind = 'loan' and not exists (select 1 from public.movements r where r.reversal_of = m.id);
  if round(p_amount, 2) > l.principal - l.repaid_before - v_repaid + 0.005 then
    raise exception 'Only % is still owed on this loan.', to_char(l.principal - l.repaid_before - v_repaid, 'FM999,999,990.00'); end if;
  return private.add_movement(p_date, p_from, 'loan', p_amount, 'loan', l.lender || ', repayment', null, case when p_from = 'bank' then 'Transfer' end, null, p_loan_id);
end $$;

create or replace function public.set_loan_contingent(p_loan_id bigint, p_amount numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  update public.loans set contingent = greatest(round(coalesce(p_amount, 0), 2), 0) where id = p_loan_id;
end $$;

-- Planning, partner liabilities and the position notes. Only keys that start plan_, liab_ or fp_.
create or replace function public.save_settings(p jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare k text; v text;
begin
  perform private.require_owner();
  for k, v in select key, value from jsonb_each_text(p) loop
    if k !~ '^(plan_|liab_|fp_|shop_)' then raise exception 'Setting % cannot be changed here.', k; end if;
    insert into public.settings(key, value) values (k, v) on conflict (key) do update set value = excluded.value;
  end loop;
end $$;

-- Actual month results. Empty sales and profit removes the month.
create or replace function public.save_actual(p_month date, p_sales numeric, p_gp numeric) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_m date := date_trunc('month', p_month)::date;
begin
  perform private.require_owner();
  if p_sales is null and p_gp is null then delete from public.actuals where month = v_m; return; end if;
  if p_sales is null or p_gp is null then raise exception 'Enter both sales and gross profit for the month.'; end if;
  insert into public.actuals(month, sales, gross_profit) values (v_m, round(p_sales, 2), round(p_gp, 2))
  on conflict (month) do update set sales = excluded.sales, gross_profit = excluded.gross_profit;
end $$;

-- ------------------------------------------------------- new users
create or replace function private.handle_new_user() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles(id, name, role) values (new.id, coalesce(new.raw_user_meta_data->>'name', new.email), 'accountant') on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();
insert into public.profiles(id, name, role) select id, coalesce(raw_user_meta_data->>'name', email), 'accountant' from auth.users on conflict do nothing;

-- ------------------------------------------------ security (RLS + grants)
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.invoices enable row level security;
alter table public.bills enable row level security;
alter table public.movements enable row level security;
alter table public.allocations enable row level security;
alter table public.statement_lines enable row level security;
alter table public.closed_days enable row level security;
alter table public.loans enable row level security;
alter table public.loan_payments enable row level security;
alter table public.partners enable row level security;
alter table public.actuals enable row level security;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for select to authenticated using (id = auth.uid() or public.is_owner());
do $$ declare t text; begin
  foreach t in array array['settings','invoices','bills','movements','allocations','statement_lines','closed_days','loans','loan_payments','partners','actuals'] loop
    execute format('drop policy if exists owner_read on public.%I', t);
    execute format('create policy owner_read on public.%I for select to authenticated using (public.is_owner())', t);
  end loop;
end $$;

-- Tables: read only, nobody writes directly. Functions: signed-in users only.
-- ---------------------------------------------------------------- v3: days closed without a count
-- A day is normally closed by counting the till. In rare cases (for example the shop was shut) an owner can close a day at the
-- system's figure without a count. Such a day is marked "uncounted" everywhere so it is never mistaken for a counted day.
alter table public.closed_days add column if not exists uncounted boolean not null default false;

create or replace function public.reopen_day(p_date date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin perform private.require_owner(); delete from public.closed_days where date = p_date; perform private.log_activity('Day reopened', to_char(p_date, 'DD Mon YYYY'), null); end $$;

create or replace function public.close_uncounted(p_date date, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp numeric; v_name text;
begin
  perform private.require_owner();
  if p_date > private.shop_today() then raise exception 'You cannot close a future day.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason this day is being closed without a count.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'This day is already closed.'; end if;
  v_exp := private.acct_balance('till', p_date);
  select name into v_name from public.profiles where id = auth.uid();
  insert into public.closed_days(date, expected, counted, diff, reason, closed_by, uncounted)
  values (p_date, v_exp, v_exp, 0, trim(p_reason), v_name, true);
  perform private.log_activity('Day closed without a count', to_char(p_date, 'DD Mon YYYY') || ': ' || trim(p_reason), null);
end $$;


-- ---------------------------------------------------------------- v4: reversing entries, activity log
-- Nothing is ever deleted. A wrong entry is cancelled by an opposite entry on the same date, with a reason, so the
-- books balance and the history stays. The app hides a cancelled entry and its cancelling twin from the normal screens.
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_name text,
  action text not null,
  detail text not null default '',
  amount numeric(14,2)
);
alter table public.activity_log enable row level security;
drop policy if exists owner_read on public.activity_log;
create policy owner_read on public.activity_log for select to authenticated using (public.is_owner());

create or replace function private.log_activity(p_action text, p_detail text, p_amount numeric) returns void language plpgsql as $$
declare v_by text;
begin
  select name into v_by from public.profiles where id = auth.uid();
  insert into public.activity_log(by_name, action, detail, amount) values (v_by, p_action, coalesce(p_detail, ''), p_amount);
end $$;

-- Cancel one money entry. Payments received or made lose their link to the invoices or bills they settled.
create or replace function private.do_reverse(p_id bigint, p_reason text) returns bigint language plpgsql as $$
declare m public.movements; v_new bigint;
begin
  select * into m from public.movements where id = p_id for update;
  if not found then raise exception 'Entry not found.'; end if;
  if m.kind in ('reversal','adjust','opening','loan_in') then raise exception 'This kind of entry cannot be reversed here.'; end if;
  if exists (select 1 from public.movements r where r.reversal_of = m.id) then raise exception 'This entry was already reversed.'; end if;
  v_new := private.add_movement(m.date, m.to_acct, m.from_acct, m.amount, 'reversal', 'Reversal of entry ' || m.id || ': ' || trim(p_reason), null, m.method, m.partner, m.ref_loan);
  update public.movements set reversal_of = m.id where id = v_new;
  delete from public.allocations where movement_id = m.id;
  delete from public.loan_payments where movement_id = m.id;
  update public.statement_lines set movement_id = null where movement_id = m.id;
  perform private.log_activity('Entry reversed', m.kind || ', ' || m.date || ', ' || m.note || '. Reason: ' || trim(p_reason), m.amount);
  return v_new;
end $$;

create or replace function public.reverse_entry(p_id bigint, p_reason text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for reversing this entry.'; end if;
  return private.do_reverse(p_id, p_reason);
end $$;

-- Cancel a whole sale: its payments are reversed and the invoice no longer counts anywhere.
create or replace function public.void_sale(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; r record;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for cancelling this sale.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if i.voided_at is not null then raise exception 'This sale is already cancelled.'; end if;
  if exists (select 1 from public.allocations a where a.invoice_id = p_id and exists (select 1 from public.allocations o where o.movement_id = a.movement_id and o.invoice_id is distinct from p_id)) then
    raise exception 'A payment on this sale also settled other invoices. Reverse that payment first, then cancel the sale.'; end if;
  for r in select distinct movement_id from public.allocations where invoice_id = p_id loop
    perform private.do_reverse(r.movement_id, 'Sale ' || i.no || ' cancelled: ' || trim(p_reason));
  end loop;
  update public.invoices set voided_at = now(), void_reason = trim(p_reason) where id = p_id;
  perform private.log_activity('Sale cancelled', 'Invoice ' || i.no || ', ' || i.customer || '. Reason: ' || trim(p_reason), i.amount);
end $$;

create or replace function public.void_bill(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bills; r record;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for cancelling this bill.'; end if;
  select * into b from public.bills where id = p_id for update;
  if not found then raise exception 'Bill not found.'; end if;
  if b.voided_at is not null then raise exception 'This bill is already cancelled.'; end if;
  if exists (select 1 from public.allocations a where a.bill_id = p_id and exists (select 1 from public.allocations o where o.movement_id = a.movement_id and o.bill_id is distinct from p_id)) then
    raise exception 'A payment on this bill also settled other bills. Reverse that payment first, then cancel the bill.'; end if;
  for r in select distinct movement_id from public.allocations where bill_id = p_id loop
    perform private.do_reverse(r.movement_id, 'Bill ' || b.no || ' cancelled: ' || trim(p_reason));
  end loop;
  update public.bills set voided_at = now(), void_reason = trim(p_reason) where id = p_id;
  perform private.log_activity('Bill cancelled', 'Bill ' || b.no || ', ' || b.supplier || '. Reason: ' || trim(p_reason), b.amount);
end $$;

-- Who did what and when, newest first. Owners only.
create or replace function public.activity_feed(p_limit int default 300) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  return coalesce((select jsonb_agg(jsonb_build_object('at', q.at, 'who', q.who, 'action', q.action, 'detail', q.detail, 'amount', q.amount) order by q.at desc)
    from (
      select at, who, action, detail, amount from (
        select m.created_at as at, m.by_name as who, 'Money entry' as action, m.kind || ', ' || m.date || ': ' || m.note as detail, m.amount
          from public.movements m where m.kind not in ('reversal','opening')
        union all
        select i.created_at, p.name, 'Sale', 'Invoice ' || i.no || ', ' || i.customer || ', ' || i.type, i.amount
          from public.invoices i left join public.profiles p on p.id = i.created_by
        union all
        select b.created_at, p.name, 'Supplier bill', 'Bill ' || b.no || ', ' || b.supplier, b.amount
          from public.bills b left join public.profiles p on p.id = b.created_by
        union all
        select l.at, l.by_name, l.action, l.detail, l.amount from public.activity_log l
      ) u order by at desc limit greatest(least(coalesce(p_limit, 300), 1000), 1)
    ) q), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- v5: bank sales, one name per customer/supplier, owners pay suppliers, no partner withdrawals
-- Sale types: Cash, POS (card), Bank (transfer or cheque), Credit.
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.invoices'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%Cash%POS%' loop
    execute format('alter table public.invoices drop constraint %I', c);
  end loop;
  alter table public.invoices add constraint invoices_type_check check (type in ('Cash','POS','Bank','Credit'));
end $$;

-- One spelling per person. "marina fitout", " Marina  Fitout " and "Marina Fitout" are the same customer, and the first spelling wins.
-- A sale with no name (or the old "Walk-in") is a "Cash customer".
create or replace function private.canon_name(p_kind text, p_name text) returns text
language plpgsql stable as $$
declare v text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'); v_hit text;
begin
  if p_kind = 'customer' then
    if v = '' or lower(v) in ('walk-in', 'walk in', 'walkin', 'cash customer') then return 'Cash customer'; end if;
    select customer into v_hit from public.invoices where lower(regexp_replace(trim(customer), '\s+', ' ', 'g')) = lower(v) order by id limit 1;
  else
    select supplier into v_hit from public.bills where lower(regexp_replace(trim(supplier), '\s+', ' ', 'g')) = lower(v) order by id limit 1;
  end if;
  return coalesce(v_hit, v);
end $$;

update public.invoices set customer = 'Cash customer' where lower(trim(customer)) in ('walk-in', 'walk in', 'walkin');

create or replace function public.add_sale(
  p_date date, p_no text, p_customer text, p_type text, p_amount numeric, p_terms int, p_received numeric, p_mode text,
  p_remarks text default '', p_discount numeric default 0, p_method text default null
) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_mid bigint; v_rec numeric := round(coalesce(p_received, 0), 2); v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('customer', p_customer); v_bank boolean := (p_type in ('POS','Bank') or p_mode = 'Bank');
begin
  perform private.require_user();
  if private.my_role() = 'accountant' and p_date <> private.shop_today() then raise exception 'You can record sales for today only.'; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if p_type not in ('Cash','POS','Bank','Credit') then raise exception 'Choose a sale type.'; end if;
  if v_disc < 0 or v_rec < 0 then raise exception 'Amounts cannot be negative.'; end if;
  if v_rec + v_disc > v_amt + 0.005 then raise exception 'Amount received plus discount is more than the sale amount.'; end if;
  if v_rec + v_disc < v_amt - 0.005 then
    if p_type <> 'Credit' then raise exception 'A sale that is not paid in full must be recorded as Credit.'; end if;
    if v_name = 'Cash customer' then raise exception 'Enter the customer''s name. A sale that is not paid in full has to be followed up by name.'; end if;
  end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  if exists (select 1 from public.closed_days where date = p_date) then raise exception 'That day is closed. An owner must reopen it first.'; end if;
  if exists (select 1 from public.invoices where no = trim(p_no)) then raise exception 'Invoice % already exists.', p_no; end if;
  insert into public.invoices(no, date, customer, type, amount, terms, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, v_name, p_type, v_amt, case when p_type = 'Credit' then coalesce(p_terms, 0) else 0 end,
          coalesce(p_remarks, ''), v_disc, case when v_disc > 0 then p_date end, auth.uid())
  returning id into v_id;
  if v_rec > 0.005 then
    v_mid := private.add_movement(p_date, 'customer', case when v_bank then 'bank' else 'till' end, v_rec, 'receipt',
                                  p_type || ' sale ' || trim(p_no) || ', ' || v_name, null,
                                  case when p_type = 'POS' then 'POS' when v_bank then coalesce(p_method, 'Transfer') end);
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, v_id, v_rec);
  end if;
  return v_id;
end $$;

create or replace function public.add_bill(p_date date, p_no text, p_supplier text, p_amount numeric, p_terms int, p_pdc date,
  p_supplier_inv text default '', p_remarks text default '', p_discount numeric default 0)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_disc numeric := round(coalesce(p_discount, 0), 2); v_name text := private.canon_name('supplier', p_supplier);
begin
  perform private.require_owner();
  if v_name = '' then raise exception 'Enter a supplier name.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the bill amount.'; end if;
  if v_disc < 0 or v_disc > p_amount then raise exception 'The discount cannot be more than the bill amount.'; end if;
  if exists (select 1 from public.bills where no = trim(p_no)) then raise exception 'Bill % already exists.', p_no; end if;
  insert into public.bills(no, date, supplier, amount, terms, pdc_date, supplier_inv, remarks, discount, discount_date, created_by)
  values (trim(p_no), p_date, v_name, round(p_amount, 2), coalesce(p_terms, 0), p_pdc, coalesce(p_supplier_inv, ''), coalesce(p_remarks, ''),
          v_disc, case when v_disc > 0 then p_date end, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.import_open_invoices(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.invoices where no = x->>'no') then raise exception 'Invoice % already exists.', x->>'no'; end if;
    insert into public.invoices(no, date, customer, type, amount, terms, created_by)
    values (x->>'no', (x->>'date')::date, private.canon_name('customer', x->>'customer'), 'Credit', round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.import_open_bills(p jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; n int := 0;
begin
  perform private.require_owner();
  for x in select * from jsonb_array_elements(p) loop
    if exists (select 1 from public.bills where no = x->>'no') then raise exception 'Bill % already exists.', x->>'no'; end if;
    insert into public.bills(no, date, supplier, amount, terms, pdc_date, created_by)
    values (x->>'no', (x->>'date')::date, private.canon_name('supplier', x->>'supplier'), round((x->>'amount')::numeric, 2), coalesce((x->>'terms')::int, 0), nullif(x->>'pdc', '')::date, auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;

-- Paying suppliers: from the bank, the till, or cash an owner is carrying (ownerA = Yusuf, ownerB = Hunaid).
create or replace function public.pay_bills(p_date date, p_supplier text, p_amount numeric, p_from text, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_left numeric := round(p_amount, 2); v_owed numeric; v_mid bigint; r record; v_use numeric;
begin
  perform private.require_owner();
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Pay from the bank, the till or an owner''s cash.'; end if;
  select coalesce(sum(balance), 0) into v_owed from private.bill_bal where supplier = p_supplier and balance > 0.005;
  if v_owed <= 0.005 then raise exception 'Nothing to allocate this payment to.'; end if;
  if v_left > v_owed + 0.005 then raise exception 'You only owe % to this supplier. Lower the amount.', to_char(v_owed, 'FM999,999,990.00'); end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_left, 'payment',
    'Payment to ' || p_supplier || case p_from when 'ownerA' then ' (from Yusuf''s cash)' when 'ownerB' then ' (from Hunaid''s cash)' else '' end, null,
    case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, balance from private.bill_bal where supplier = p_supplier and balance > 0.005 order by due, id loop
    exit when v_left <= 0.005;
    v_use := least(v_left, r.balance);
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, v_use);
    v_left := round(v_left - v_use, 2);
  end loop;
  return v_mid;
end $$;

create or replace function public.pay_bills_manual(p_date date, p_supplier text, p_from text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  perform private.require_owner();
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Pay from the bank, the till or an owner''s cash.'; end if;
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.bill_bal where id = r.id and private.canon_name('supplier', supplier) = private.canon_name('supplier', p_supplier);
    if v_bal is null then raise exception 'A bill does not belong to this supplier.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the bill balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one bill.'; end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_total, 'payment',
    'Payment to ' || p_supplier || case p_from when 'ownerA' then ' (from Yusuf''s cash)' when 'ownerB' then ' (from Hunaid''s cash)' else '' end, null,
    case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

-- Cash an owner carries must end up banked, returned to the till, spent on the business or paid to a supplier.
-- "Kept personally" is gone. Partner withdrawals are no longer tracked (old entries stay in the books untouched).
create or replace function public.move_cash(p_date date, p_kind text, p_owner text, p_amount numeric, p_note text, p_category text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_from text; v_to text; v_label text; v_name text;
begin
  perform private.require_owner();
  if p_kind <> 'withdraw' and p_owner not in ('ownerA','ownerB') then raise exception 'Choose an owner.'; end if;
  v_name := case p_owner when 'ownerA' then 'Yusuf' else 'Hunaid' end;
  case p_kind
    when 'take'     then v_from := 'till';    v_to := p_owner;   v_label := v_name || ' took cash';
    when 'deposit'  then v_from := p_owner;   v_to := 'bank';    v_label := v_name || ' cash deposit';
    when 'return'   then v_from := p_owner;   v_to := 'till';    v_label := v_name || ' returned cash to till';
    when 'spend'    then v_from := p_owner;   v_to := 'expense'; v_label := v_name || ' spent on business';
    when 'withdraw' then v_from := 'bank';    v_to := 'till';    v_label := 'Cash withdrawal for till';
    else raise exception 'Unknown cash movement.';
  end case;
  return private.add_movement(p_date, v_from, v_to, p_amount, p_kind,
    case when coalesce(p_note, '') <> '' then v_label || ': ' || p_note else v_label end,
    case when p_kind = 'spend' then coalesce(nullif(p_category, ''), 'Miscellaneous') end);
end $$;

drop function if exists public.partner_move(date, text, text, numeric, text, text);
drop function if exists public.set_partner_opening(text, numeric);

-- ---------------------------------------------------------------- v6: the accountant can collect payments, pay suppliers from the till and record expenses (today only)
create or replace function private.do_receive(p_date date, p_customer text, p_mode text, p_lines jsonb, p_method text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.invoice_bal where id = r.id and customer = p_customer;
    if v_bal is null then raise exception 'An invoice does not belong to this customer.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the invoice balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one invoice.'; end if;
  v_mid := private.add_movement(p_date, 'customer', case when p_mode = 'Bank' then 'bank' else 'till' end, v_total, 'receipt', 'Payment from ' || p_customer, null,
                                case when p_mode = 'Bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, invoice_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

create or replace function private.do_pay(p_date date, p_supplier text, p_from text, p_lines jsonb, p_method text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_bal numeric; v_total numeric := 0; v_mid bigint;
begin
  if p_from not in ('till','bank','ownerA','ownerB') then raise exception 'Pay from the bank, the till or an owner''s cash.'; end if;
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    select balance into v_bal from private.bill_bal where id = r.id and private.canon_name('supplier', supplier) = private.canon_name('supplier', p_supplier);
    if v_bal is null then raise exception 'A bill does not belong to this supplier.'; end if;
    if r.amt > v_bal + 0.005 then raise exception 'An amount is more than the bill balance of %.', to_char(v_bal, 'FM999,999,990.00'); end if;
    v_total := v_total + r.amt;
  end loop;
  if v_total <= 0.005 then raise exception 'Enter an amount for at least one bill.'; end if;
  v_mid := private.add_movement(p_date, p_from, 'supplier', v_total, 'payment',
    'Payment to ' || p_supplier || case p_from when 'ownerA' then ' (from Yusuf''s cash)' when 'ownerB' then ' (from Hunaid''s cash)' else '' end, null,
    case when p_from = 'bank' then coalesce(p_method, 'Transfer') end);
  for r in select id, round(sum(amount), 2) as amt from jsonb_to_recordset(p_lines) as t(id bigint, amount numeric) group by id having sum(amount) > 0.005 loop
    insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, r.amt);
  end loop;
  return v_mid;
end $$;

create or replace function public.receive_payment_manual(p_date date, p_customer text, p_mode text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin perform private.require_owner(); return private.do_receive(p_date, p_customer, p_mode, p_lines, p_method); end $$;

create or replace function public.pay_bills_manual(p_date date, p_supplier text, p_from text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin perform private.require_owner(); return private.do_pay(p_date, p_supplier, p_from, p_lines, p_method); end $$;

-- Accountant entries: today only, and money out only from the shop till. Owners can use them too.
create or replace function public.acct_receive(p_customer text, p_mode text, p_lines jsonb, p_method text default null)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  if p_mode not in ('Cash','Bank') then raise exception 'Choose cash or bank.'; end if;
  return private.do_receive(private.shop_today(), p_customer, p_mode, p_lines, p_method);
end $$;

create or replace function public.acct_pay_supplier(p_supplier text, p_lines jsonb)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  return private.do_pay(private.shop_today(), p_supplier, 'till', p_lines, null);
end $$;

create or replace function public.acct_expense(p_amount numeric, p_category text, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_user();
  if p_category not in ('Direct','Indirect','Miscellaneous','Daily') then raise exception 'Choose a category.'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount.'; end if;
  return private.add_movement(private.shop_today(), 'till', 'expense', round(p_amount, 2), 'expense', coalesce(nullif(trim(p_note), ''), p_category), p_category, null);
end $$;


-- ---------------------------------------------------------------- v7: owner can edit a sale
-- Customer, amount, discount, credit terms and remarks can be corrected, with a reason that is kept in the activity log.
-- Money already received is never touched: the new amount (after discount) cannot be less than what has been received.
-- The invoice date and number stay as they are (the money was recorded on that day); a wrong date means cancel and re-enter.
create or replace function public.edit_invoice(
  p_id bigint, p_customer text, p_amount numeric, p_discount numeric, p_terms int, p_remarks text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; v_paid numeric; v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('customer', p_customer); v_bal numeric; v_type text; v_terms int; v_before text; v_after text;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if i.voided_at is not null then raise exception 'This sale is cancelled and cannot be edited.'; end if;
  if exists (select 1 from public.closed_days where date = i.date) then raise exception 'That day (%) is closed. Reopen it first to edit this sale.', i.date; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if v_disc < 0 then raise exception 'The discount cannot be negative.'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.allocations where invoice_id = p_id;
  v_bal := round(v_amt - v_disc - v_paid, 2);
  if v_bal < -0.005 then
    raise exception '% has already been received on this sale. The amount after discount cannot be less than that. Reverse a payment first if it was wrong.', v_paid; end if;
  v_type := i.type; v_terms := coalesce(p_terms, i.terms, 0);
  if v_bal > 0.005 then
    if v_name = 'Cash customer' then raise exception 'Enter the customer''s name. A sale that is not paid in full is followed up by name.'; end if;
    v_type := 'Credit';
  end if;
  if v_type <> 'Credit' then v_terms := 0; end if;
  v_before := i.customer || ', ' || i.amount || ' less ' || i.discount || ' discount, ' || i.terms || ' days';
  v_after  := v_name || ', ' || v_amt || ' less ' || v_disc || ' discount, ' || v_terms || ' days';
  update public.invoices set customer = v_name, amount = v_amt, discount = v_disc, type = v_type, terms = v_terms,
         remarks = coalesce(p_remarks, ''),
         discount_date = case when v_disc <= 0 then null when v_disc is distinct from i.discount then private.shop_today() else i.discount_date end
   where id = p_id;
  perform private.log_activity('Sale edited', 'Invoice ' || i.no || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;


-- ---------------------------------------------------------------- v8: pay a supplier with a post-dated cheque (PDC)
-- No money moves when the cheque is written. The cheque date becomes the due date of the bills it covers, so they show under
-- "Cheques clearing" until the cheque is cashed; the payment is then recorded as a bank payment on that day.
create or replace function public.set_bill_pdc(p_supplier text, p_lines jsonb, p_date date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare x jsonb; b record; v_total numeric := 0; v_nos text := ''; v_sup text := private.canon_name('supplier', p_supplier);
begin
  perform private.require_owner();
  if p_date is null or p_date <= private.shop_today() then raise exception 'A post-dated cheque must carry a future date.'; end if;
  if p_lines is null or jsonb_array_length(p_lines) = 0 then raise exception 'Choose the bills this cheque is for.'; end if;
  for x in select * from jsonb_array_elements(p_lines) loop
    select bl.id, bl.no, bl.supplier, bb.balance into b from public.bills bl join private.bill_bal bb on bb.id = bl.id where bl.id = (x->>'id')::bigint for update of bl;
    if not found then raise exception 'Bill not found.'; end if;
    if private.canon_name('supplier', b.supplier) <> v_sup then raise exception 'Bill % does not belong to %.', b.no, v_sup; end if;
    if b.balance <= 0.005 then raise exception 'Bill % is already settled.', b.no; end if;
    if round((x->>'amount')::numeric, 2) > b.balance + 0.005 then raise exception 'The cheque amount for bill % is more than the % still owed.', b.no, b.balance; end if;
    update public.bills set pdc_date = p_date where id = b.id;
    v_total := v_total + round((x->>'amount')::numeric, 2); v_nos := v_nos || case when v_nos = '' then '' else ', ' end || b.no;
  end loop;
  perform private.log_activity('Cheque issued', 'Post-dated cheque to ' || v_sup || ' dated ' || p_date || ' for bill(s) ' || v_nos, v_total);
end $$;


-- ---------------------------------------------------------------- v10: post-dated cheques, one cheque for many bills
-- A cheque is issued for WHOLE bills (never part of a bill), usually all of one supplier's bills for a month. Nothing is paid until the
-- cheque clears; then one click pays every bill on it from the bank. Replaces the earlier per-bill set_bill_pdc.
drop function if exists public.set_bill_pdc(text, jsonb, date);
create table if not exists public.cheques (
  id bigint generated always as identity primary key,
  supplier text not null,
  no text not null,
  date date not null,
  amount numeric(14,2) not null check (amount > 0),
  note text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  cleared_on date,
  voided_at timestamptz,
  void_reason text
);
alter table public.bills add column if not exists cheque_id bigint references public.cheques(id);
alter table public.cheques enable row level security;
drop policy if exists owner_read on public.cheques;
create policy owner_read on public.cheques for select to authenticated using (public.is_owner());

create or replace function public.issue_cheque(p_supplier text, p_bill_ids jsonb, p_no text, p_date date, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; v_sup text := private.canon_name('supplier', p_supplier); v_total numeric := 0; v_nos text := ''; v_id bigint; v_n int := 0; v_ids bigint[];
begin
  perform private.require_owner();
  select coalesce(array_agg(distinct value::bigint), '{}') into v_ids from jsonb_array_elements_text(coalesce(p_bill_ids, '[]'::jsonb));
  if coalesce(trim(p_no), '') = '' then raise exception 'Enter the cheque number.'; end if;
  if p_date is null or p_date <= private.shop_today() then raise exception 'A post-dated cheque must carry a future date.'; end if;
  if cardinality(v_ids) = 0 then raise exception 'Choose the bills this cheque is for.'; end if;
  if exists (select 1 from public.cheques where supplier = v_sup and no = trim(p_no) and voided_at is null) then
    raise exception 'Cheque % to % is already recorded.', trim(p_no), v_sup; end if;
  for b in select bl.id, bl.no, bl.supplier, bl.cheque_id, bb.balance from public.bills bl join private.bill_bal bb on bb.id = bl.id
           where bl.id = any(v_ids) order by bl.date, bl.id for update of bl loop
    if private.canon_name('supplier', b.supplier) <> v_sup then raise exception 'Bill % does not belong to %.', b.no, v_sup; end if;
    if b.balance <= 0.005 then raise exception 'Bill % is already settled.', b.no; end if;
    if b.cheque_id is not null and exists (select 1 from public.cheques c where c.id = b.cheque_id and c.voided_at is null and c.cleared_on is null) then
      raise exception 'Bill % is already on a cheque.', b.no; end if;
    v_total := v_total + b.balance; v_nos := v_nos || case when v_nos = '' then '' else ', ' end || b.no; v_n := v_n + 1;
  end loop;
  if v_n <> cardinality(v_ids) then raise exception 'A bill was not found.'; end if;
  insert into public.cheques(supplier, no, date, amount, note, created_by) values (v_sup, trim(p_no), p_date, round(v_total, 2), coalesce(trim(p_note), ''), auth.uid()) returning id into v_id;
  update public.bills set cheque_id = v_id, pdc_date = p_date where id = any(v_ids);
  perform private.log_activity('Cheque issued', 'Post-dated cheque ' || trim(p_no) || ' to ' || v_sup || ' dated ' || p_date || ' for bill(s) ' || v_nos || case when coalesce(trim(p_note), '') <> '' then '. ' || trim(p_note) else '' end, v_total);
  return v_id;
end $$;

-- The cheque has been cashed: pay every bill on it in full from the bank.
create or replace function public.clear_cheque(p_id bigint, p_date date) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.cheques; v_lines jsonb; v_mid bigint; v_date date := coalesce(p_date, private.shop_today());
begin
  perform private.require_owner();
  select * into c from public.cheques where id = p_id for update;
  if not found or c.voided_at is not null then raise exception 'Cheque not found.'; end if;
  if c.cleared_on is not null then raise exception 'This cheque is already marked as cleared.'; end if;
  if v_date > private.shop_today() then raise exception 'The clearing date cannot be in the future.'; end if;
  select jsonb_agg(jsonb_build_object('id', bl.id, 'amount', bb.balance)) into v_lines
    from public.bills bl join private.bill_bal bb on bb.id = bl.id where bl.cheque_id = c.id and bb.balance > 0.005;
  if v_lines is null then raise exception 'There is nothing left to pay on this cheque.'; end if;
  v_mid := private.do_pay(v_date, c.supplier, 'bank', v_lines, 'Cheque');
  update public.movements set note = 'Cheque ' || c.no || ' to ' || c.supplier || ' cleared' where id = v_mid;
  update public.cheques set cleared_on = v_date where id = c.id;
  perform private.log_activity('Cheque cleared', 'Cheque ' || c.no || ' to ' || c.supplier || ' cleared on ' || v_date, c.amount);
  return v_mid;
end $$;

-- Written by mistake or replaced: the bills go back to their normal due dates.
create or replace function public.cancel_cheque(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.cheques;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason.'; end if;
  select * into c from public.cheques where id = p_id for update;
  if not found or c.voided_at is not null then raise exception 'Cheque not found.'; end if;
  if c.cleared_on is not null then raise exception 'This cheque has cleared. Reverse the payment instead.'; end if;
  update public.bills set cheque_id = null, pdc_date = null where cheque_id = c.id;
  update public.cheques set voided_at = now(), void_reason = trim(p_reason) where id = c.id;
  perform private.log_activity('Cheque cancelled', 'Cheque ' || c.no || ' to ' || c.supplier || ' cancelled. Reason: ' || trim(p_reason), c.amount);
end $$;

-- ==================== v11: edit a supplier bill (owner only, reason required, logged) ====================
create or replace function public.edit_bill(
  p_id bigint, p_supplier text, p_amount numeric, p_discount numeric, p_terms int, p_supplier_inv text, p_remarks text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bills; v_paid numeric; v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('supplier', p_supplier); v_terms int; v_before text; v_after text; v_chq text;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into b from public.bills where id = p_id for update;
  if not found then raise exception 'Bill not found.'; end if;
  if b.voided_at is not null then raise exception 'This bill is cancelled and cannot be edited.'; end if;
  if coalesce(trim(p_supplier), '') = '' then raise exception 'Enter the supplier name.'; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the bill amount.'; end if;
  if v_disc < 0 then raise exception 'The discount cannot be negative.'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.allocations where bill_id = p_id;
  if round(v_amt - v_disc - v_paid, 2) < -0.005 then
    raise exception '% has already been paid on this bill. The amount after discount cannot be less than that. Reverse a payment first if it was wrong.', v_paid; end if;
  -- a bill on a cheque that has not cleared is part of that cheque's total, so its money fields stay as they are
  select c.no into v_chq from public.cheques c where c.id = b.cheque_id and c.voided_at is null and c.cleared_on is null;
  if v_chq is not null and (v_amt <> b.amount or v_disc <> b.discount or private.canon_name('supplier', b.supplier) <> v_name) then
    raise exception 'This bill is on cheque %. Cancel that cheque first to change the amount, discount or supplier.', v_chq; end if;
  v_terms := coalesce(p_terms, b.terms, 0);
  v_before := b.supplier || ', ' || b.amount || ' less ' || b.discount || ' discount, ' || b.terms || ' days, supplier inv "' || b.supplier_inv || '"';
  v_after  := v_name || ', ' || v_amt || ' less ' || v_disc || ' discount, ' || v_terms || ' days, supplier inv "' || coalesce(trim(p_supplier_inv), '') || '"';
  update public.bills set supplier = v_name, amount = v_amt, discount = v_disc, terms = v_terms,
         supplier_inv = coalesce(trim(p_supplier_inv), ''), remarks = coalesce(p_remarks, ''),
         discount_date = case when v_disc <= 0 then null when v_disc is distinct from b.discount then private.shop_today() else b.discount_date end
   where id = p_id;
  perform private.log_activity('Bill edited', 'Bill ' || b.no || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

-- ==================== v12: edit and delete everywhere (owners everything, accountant the sales side of today) ====================
alter table public.loans add column if not exists voided_at timestamptz;
alter table public.loans add column if not exists void_reason text;

-- Owners may change anything. The accountant may change only sales entered today.
create or replace function private.sale_side_ok(p_date date) returns void language plpgsql as $$
begin
  if private.my_role() = 'owner' then return; end if;
  if private.my_role() is null then raise exception 'Not signed in.'; end if;
  if p_date is distinct from private.shop_today() then raise exception 'The accountant can change only sales entered today. Ask an owner.'; end if;
end $$;

create or replace function public.edit_invoice(
  p_id bigint, p_customer text, p_amount numeric, p_discount numeric, p_terms int, p_remarks text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; v_paid numeric; v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('customer', p_customer); v_bal numeric; v_type text; v_terms int; v_before text; v_after text;
begin
  perform private.require_user();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  perform private.sale_side_ok(i.date);
  if i.voided_at is not null then raise exception 'This sale is cancelled and cannot be edited.'; end if;
  if exists (select 1 from public.closed_days where date = i.date) then raise exception 'That day (%) is closed. Reopen it first to edit this sale.', i.date; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if v_disc < 0 then raise exception 'The discount cannot be negative.'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.allocations where invoice_id = p_id;
  v_bal := round(v_amt - v_disc - v_paid, 2);
  if v_bal < -0.005 then
    raise exception '% has already been received on this sale. The amount after discount cannot be less than that. Reverse a payment first if it was wrong.', v_paid; end if;
  v_type := i.type; v_terms := coalesce(p_terms, i.terms, 0);
  if v_bal > 0.005 then
    if v_name = 'Cash customer' then raise exception 'Enter the customer''s name. A sale that is not paid in full is followed up by name.'; end if;
    v_type := 'Credit';
  end if;
  if v_type <> 'Credit' then v_terms := 0; end if;
  v_before := i.customer || ', ' || i.amount || ' less ' || i.discount || ' discount, ' || i.terms || ' days';
  v_after  := v_name || ', ' || v_amt || ' less ' || v_disc || ' discount, ' || v_terms || ' days';
  update public.invoices set customer = v_name, amount = v_amt, discount = v_disc, type = v_type, terms = v_terms,
         remarks = coalesce(p_remarks, ''),
         discount_date = case when v_disc <= 0 then null when v_disc is distinct from i.discount then private.shop_today() else i.discount_date end
   where id = p_id;
  perform private.log_activity('Sale edited', 'Invoice ' || i.no || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

create or replace function public.void_sale(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; r record;
begin
  perform private.require_user();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for cancelling this sale.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  perform private.sale_side_ok(i.date);
  if i.voided_at is not null then raise exception 'This sale is already cancelled.'; end if;
  if exists (select 1 from public.allocations a where a.invoice_id = p_id and exists (select 1 from public.allocations o where o.movement_id = a.movement_id and o.invoice_id is distinct from p_id)) then
    raise exception 'A payment on this sale also settled other invoices. Reverse that payment first, then cancel the sale.'; end if;
  for r in select distinct movement_id from public.allocations where invoice_id = p_id loop
    perform private.do_reverse(r.movement_id, 'Sale ' || i.no || ' cancelled: ' || trim(p_reason));
  end loop;
  update public.invoices set voided_at = now(), void_reason = trim(p_reason) where id = p_id;
  perform private.log_activity('Sale cancelled', 'Invoice ' || i.no || ', ' || i.customer || '. Reason: ' || trim(p_reason), i.amount);
end $$;

-- Delete an entry. Owners: any entry. The accountant: customer payments entered today.
create or replace function public.reverse_entry(p_id bigint, p_reason text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.movements;
begin
  perform private.require_user();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for deleting this entry.'; end if;
  if private.my_role() <> 'owner' then
    select * into m from public.movements where id = p_id;
    if not found or m.kind <> 'receipt' or m.from_acct <> 'customer' or m.date <> private.shop_today() then
      raise exception 'The accountant can delete only customer payments entered today. Ask an owner.'; end if;
  end if;
  return private.do_reverse(p_id, p_reason);
end $$;

-- Edit an entry: date, amount, note, category, where the money came from or went to, bank method.
create or replace function public.edit_entry(
  p_id bigint, p_date date, p_amount numeric, p_note text, p_category text, p_account text, p_method text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.movements; v_amt numeric := round(p_amount, 2); v_from text; v_to text; v_n int; v_a public.allocations; v_bal numeric;
        v_cat text; v_method text; v_note text; a text; v_before text; v_after text;
begin
  perform private.require_user();
  perform pg_advisory_xact_lock(727001);
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into m from public.movements where id = p_id for update;
  if not found then raise exception 'Entry not found.'; end if;
  if m.kind not in ('receipt','payment','expense','take','deposit','return','spend','withdraw','bank_in','bank_out','loan') then
    raise exception 'This kind of entry cannot be edited. Delete it and enter it again.'; end if;
  if m.reversal_of is not null or exists (select 1 from public.movements r where r.reversal_of = m.id) then raise exception 'This entry was already deleted.'; end if;
  if private.my_role() <> 'owner' then
    if m.kind <> 'receipt' or m.from_acct <> 'customer' or m.date <> private.shop_today() or p_date is distinct from private.shop_today() then
      raise exception 'The accountant can change only customer payments entered today. Ask an owner.'; end if;
  end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above zero.'; end if;
  if p_date is null then raise exception 'Pick a date.'; end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  v_from := m.from_acct; v_to := m.to_acct;
  if coalesce(p_account, '') <> '' then
    if m.kind in ('expense','payment') and m.from_acct in ('till','bank','ownerA','ownerB') then
      if p_account not in ('till','bank','ownerA','ownerB') then raise exception 'Choose where the money came from.'; end if;
      v_from := p_account;
    elsif m.kind = 'receipt' and m.to_acct in ('till','bank') then
      if p_account not in ('till','bank') then raise exception 'Choose where the money was received.'; end if;
      v_to := p_account;
    end if;
  end if;
  if (m.from_acct = 'till' or m.to_acct = 'till') and exists (select 1 from public.closed_days where date = m.date) then
    raise exception 'The day of this entry (%) is closed. An owner must reopen it first.', m.date; end if;
  if (v_from = 'till' or v_to = 'till') and exists (select 1 from public.closed_days where date = p_date) then
    raise exception 'The new date (%) is closed. An owner must reopen it first.', p_date; end if;
  if v_amt <> m.amount then
    if m.kind = 'loan' then raise exception 'A loan repayment follows the loan. Delete it and enter it again, or edit the loan.'; end if;
    select count(*) into v_n from public.allocations where movement_id = m.id;
    if v_n > 1 then raise exception 'This payment settled several invoices or bills, so its amount cannot be changed. Delete it and enter it again.'; end if;
    if v_n = 1 then
      select * into v_a from public.allocations where movement_id = m.id;
      if v_a.invoice_id is not null then select balance into v_bal from private.invoice_bal where id = v_a.invoice_id;
      else select balance into v_bal from private.bill_bal where id = v_a.bill_id; end if;
      if round(v_bal + v_a.amount - v_amt, 2) < -0.005 then
        raise exception 'That is % more than the % still needs. The most this payment can be is %.', to_char(round(v_amt - v_a.amount - v_bal, 2), 'FM999,999,990.00'),
          case when v_a.invoice_id is not null then 'invoice' else 'bill' end, to_char(round(v_bal + v_a.amount, 2), 'FM999,999,990.00'); end if;
      update public.allocations set amount = v_amt where id = v_a.id;
    end if;
  end if;
  v_cat := case when m.kind in ('expense','spend') and p_category in ('Direct','Indirect','Miscellaneous','Daily') then p_category else m.category end;
  v_note := coalesce(nullif(trim(p_note), ''), m.note);
  v_method := case when v_from = 'bank' or v_to = 'bank' then coalesce(nullif(p_method, ''), m.method) else null end;
  if v_method is not null and v_method not in ('Transfer','Cheque','POS') then raise exception 'Choose transfer, cheque or card.'; end if;
  v_before := m.date || ', ' || m.amount || ', ' || m.from_acct || ' to ' || m.to_acct || ', "' || m.note || '"';
  v_after  := p_date || ', ' || v_amt || ', ' || v_from || ' to ' || v_to || ', "' || v_note || '"';
  update public.movements set date = p_date, amount = v_amt, from_acct = v_from, to_acct = v_to, note = v_note, category = v_cat, method = v_method where id = p_id;
  update public.loan_payments set date = p_date where movement_id = p_id;
  for a in select distinct x from unnest(array[m.from_acct, m.to_acct, v_from, v_to]) x where x in ('till','ownerA','ownerB','bank') loop
    if private.acct_balance(a) < -0.005 then
      raise exception '% would go below zero with this change.', case a when 'till' then 'The shop till' when 'ownerA' then 'Yusuf' when 'ownerB' then 'Hunaid' else 'The bank' end; end if;
  end loop;
  perform private.log_activity('Entry edited', m.kind || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

-- Delete a whole loan: every repayment and the money received are reversed, then the loan is removed from the screens.
create or replace function public.delete_loan(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans; r record; v_new bigint;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for deleting this loan.'; end if;
  select * into l from public.loans where id = p_id for update;
  if not found then raise exception 'Loan not found.'; end if;
  if l.voided_at is not null then raise exception 'This loan is already deleted.'; end if;
  for r in select * from public.movements m where m.ref_loan = p_id and m.reversal_of is null and m.kind in ('loan','loan_in')
             and not exists (select 1 from public.movements x where x.reversal_of = m.id) order by m.id desc loop
    if r.kind = 'loan_in' then
      v_new := private.add_movement(r.date, r.to_acct, r.from_acct, r.amount, 'reversal', 'Loan from ' || l.lender || ' deleted: ' || trim(p_reason), null, r.method, null, p_id);
      update public.movements set reversal_of = r.id where id = v_new;
    else
      perform private.do_reverse(r.id, 'Loan from ' || l.lender || ' deleted: ' || trim(p_reason));
    end if;
  end loop;
  delete from public.loan_payments where loan_id = p_id;
  update public.loans set voided_at = now(), void_reason = trim(p_reason) where id = p_id;
  perform private.log_activity('Loan deleted', l.lender || ', ' || l.principal || '. Reason: ' || trim(p_reason), l.principal);
end $$;

-- Edit a loan's terms. The amount received and the date received are fixed (delete the loan and enter it again to change those).
create or replace function public.edit_loan(
  p_id bigint, p_lender text, p_installment numeric, p_term int, p_first_due date, p_lump_due date, p_contingent numeric, p_repaid_before numeric, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.loans; v_paid int;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  if coalesce(trim(p_lender), '') = '' then raise exception 'Enter the lender.'; end if;
  select * into l from public.loans where id = p_id for update;
  if not found then raise exception 'Loan not found.'; end if;
  if l.voided_at is not null then raise exception 'This loan is deleted.'; end if;
  if l.kind = 'installment' then
    select coalesce(max(n), 0) into v_paid from public.loan_payments where loan_id = p_id;
    if coalesce(p_installment, 0) <= 0 or coalesce(p_term, 0) < greatest(v_paid, 1) or p_first_due is null then
      raise exception 'Enter the installment, the number of installments (at least the % already paid) and the first due date.', v_paid; end if;
    update public.loans set lender = trim(p_lender), installment = round(p_installment, 2), term = p_term, first_due = p_first_due,
           contingent = greatest(round(coalesce(p_contingent, 0), 2), 0) where id = p_id;
  else
    if p_lump_due is null then raise exception 'Enter the repayment due date.'; end if;
    if round(coalesce(p_repaid_before, 0), 2) < 0 or round(coalesce(p_repaid_before, 0), 2) > l.principal then raise exception 'The amount repaid before cannot be more than the loan.'; end if;
    update public.loans set lender = trim(p_lender), lump_due = p_lump_due, first_due = p_lump_due, repaid_before = round(coalesce(p_repaid_before, 0), 2),
           contingent = greatest(round(coalesce(p_contingent, 0), 2), 0) where id = p_id;
  end if;
  perform private.log_activity('Loan edited', 'Loan from ' || l.lender || ' (' || l.principal || '). Reason: ' || trim(p_reason), l.principal);
end $$;

-- Edit a cheque that has not cleared: its number, date and remarks. The bills on it follow the new date.
create or replace function public.edit_cheque(p_id bigint, p_no text, p_date date, p_note text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.cheques;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into c from public.cheques where id = p_id for update;
  if not found then raise exception 'Cheque not found.'; end if;
  if c.voided_at is not null then raise exception 'This cheque is cancelled.'; end if;
  if c.cleared_on is not null then raise exception 'This cheque has already cleared. Delete the payment instead.'; end if;
  if coalesce(trim(p_no), '') = '' then raise exception 'Enter the cheque number.'; end if;
  if p_date is null or p_date <= private.shop_today() then raise exception 'A cheque still waiting to clear needs a future date.'; end if;
  if exists (select 1 from public.cheques x where x.id <> p_id and x.voided_at is null and lower(trim(x.supplier)) = lower(trim(c.supplier)) and lower(trim(x.no)) = lower(trim(p_no))) then
    raise exception 'Cheque % for this supplier is already recorded.', trim(p_no); end if;
  update public.cheques set no = trim(p_no), date = p_date, note = coalesce(p_note, '') where id = p_id;
  update public.bills set pdc_date = p_date where cheque_id = p_id and voided_at is null;
  perform private.log_activity('Cheque edited', 'Cheque ' || c.no || ' to ' || c.supplier || ': now ' || trim(p_no) || ' dated ' || p_date || '. Reason: ' || trim(p_reason), c.amount);
end $$;

-- ==================== v13: record cheques issued in the past; cheque number and date on a bill ====================
alter table public.bills add column if not exists cheque_no text;

create or replace function public.issue_cheque(p_supplier text, p_bill_ids jsonb, p_no text, p_date date, p_note text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; v_sup text := private.canon_name('supplier', p_supplier); v_total numeric := 0; v_nos text := ''; v_id bigint; v_n int := 0; v_ids bigint[];
begin
  perform private.require_owner();
  select coalesce(array_agg(distinct value::bigint), '{}') into v_ids from jsonb_array_elements_text(coalesce(p_bill_ids, '[]'::jsonb));
  if coalesce(trim(p_no), '') = '' then raise exception 'Enter the cheque number.'; end if;
  if p_date is null then raise exception 'Enter the cheque date.'; end if;
  if cardinality(v_ids) = 0 then raise exception 'Choose the bills this cheque is for.'; end if;
  if exists (select 1 from public.cheques where supplier = v_sup and no = trim(p_no) and voided_at is null) then
    raise exception 'Cheque % to % is already recorded.', trim(p_no), v_sup; end if;
  for b in select bl.id, bl.no, bl.supplier, bl.cheque_id, bb.balance from public.bills bl join private.bill_bal bb on bb.id = bl.id
           where bl.id = any(v_ids) order by bl.date, bl.id for update of bl loop
    if private.canon_name('supplier', b.supplier) <> v_sup then raise exception 'Bill % does not belong to %.', b.no, v_sup; end if;
    if b.balance <= 0.005 then raise exception 'Bill % is already settled.', b.no; end if;
    if b.cheque_id is not null and exists (select 1 from public.cheques c where c.id = b.cheque_id and c.voided_at is null and c.cleared_on is null) then
      raise exception 'Bill % is already on a cheque.', b.no; end if;
    v_total := v_total + b.balance; v_nos := v_nos || case when v_nos = '' then '' else ', ' end || b.no; v_n := v_n + 1;
  end loop;
  if v_n <> cardinality(v_ids) then raise exception 'A bill was not found.'; end if;
  insert into public.cheques(supplier, no, date, amount, note, created_by) values (v_sup, trim(p_no), p_date, round(v_total, 2), coalesce(trim(p_note), ''), auth.uid()) returning id into v_id;
  update public.bills set cheque_id = v_id, pdc_date = p_date where id = any(v_ids);
  perform private.log_activity('Cheque issued', 'Post-dated cheque ' || trim(p_no) || ' to ' || v_sup || ' dated ' || p_date || ' for bill(s) ' || v_nos || case when coalesce(trim(p_note), '') <> '' then '. ' || trim(p_note) else '' end, v_total);
  return v_id;
end $$;

create or replace function public.edit_cheque(p_id bigint, p_no text, p_date date, p_note text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.cheques;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into c from public.cheques where id = p_id for update;
  if not found then raise exception 'Cheque not found.'; end if;
  if c.voided_at is not null then raise exception 'This cheque is cancelled.'; end if;
  if c.cleared_on is not null then raise exception 'This cheque has already cleared. Delete the payment instead.'; end if;
  if coalesce(trim(p_no), '') = '' then raise exception 'Enter the cheque number.'; end if;
  if p_date is null then raise exception 'Enter the cheque date.'; end if;
  if exists (select 1 from public.cheques x where x.id <> p_id and x.voided_at is null and lower(trim(x.supplier)) = lower(trim(c.supplier)) and lower(trim(x.no)) = lower(trim(p_no))) then
    raise exception 'Cheque % for this supplier is already recorded.', trim(p_no); end if;
  update public.cheques set no = trim(p_no), date = p_date, note = coalesce(p_note, '') where id = p_id;
  update public.bills set pdc_date = p_date where cheque_id = p_id and voided_at is null;
  perform private.log_activity('Cheque edited', 'Cheque ' || c.no || ' to ' || c.supplier || ': now ' || trim(p_no) || ' dated ' || p_date || '. Reason: ' || trim(p_reason), c.amount);
end $$;

drop function if exists public.edit_bill(bigint, text, numeric, numeric, int, text, text, text);
create or replace function public.edit_bill(
  p_id bigint, p_supplier text, p_amount numeric, p_discount numeric, p_terms int, p_supplier_inv text, p_remarks text, p_reason text,
  p_cheque_no text, p_pdc_date date
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bills; v_paid numeric; v_pdc date; v_cno text; v_rec boolean; v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('supplier', p_supplier); v_terms int; v_before text; v_after text; v_chq text;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into b from public.bills where id = p_id for update;
  if not found then raise exception 'Bill not found.'; end if;
  if b.voided_at is not null then raise exception 'This bill is cancelled and cannot be edited.'; end if;
  if coalesce(trim(p_supplier), '') = '' then raise exception 'Enter the supplier name.'; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the bill amount.'; end if;
  if v_disc < 0 then raise exception 'The discount cannot be negative.'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.allocations where bill_id = p_id;
  if round(v_amt - v_disc - v_paid, 2) < -0.005 then
    raise exception '% has already been paid on this bill. The amount after discount cannot be less than that. Reverse a payment first if it was wrong.', v_paid; end if;
  -- a bill on a cheque that has not cleared is part of that cheque's total, so its money fields stay as they are
  select c.no into v_chq from public.cheques c where c.id = b.cheque_id and c.voided_at is null and c.cleared_on is null;
  if v_chq is not null and (v_amt <> b.amount or v_disc <> b.discount or private.canon_name('supplier', b.supplier) <> v_name) then
    raise exception 'This bill is on cheque %. Cancel that cheque first to change the amount, discount or supplier.', v_chq; end if;
  v_rec := exists (select 1 from public.cheques c where c.id = b.cheque_id and c.voided_at is null);
  if v_rec then
    if p_pdc_date is distinct from b.pdc_date then raise exception 'This bill is on a cheque record. Use Edit on that cheque to change its date.'; end if;
    v_pdc := b.pdc_date; v_cno := b.cheque_no;
  else
    v_cno := nullif(trim(coalesce(p_cheque_no, '')), ''); v_pdc := p_pdc_date;
    if v_cno is not null and v_pdc is null then raise exception 'Enter the cheque date as well as the cheque number.'; end if;
  end if;
  v_terms := coalesce(p_terms, b.terms, 0);
  v_before := b.supplier || ', ' || b.amount || ' less ' || b.discount || ' discount, ' || b.terms || ' days, supplier inv "' || b.supplier_inv || '"';
  v_after  := v_name || ', ' || v_amt || ' less ' || v_disc || ' discount, ' || v_terms || ' days, supplier inv "' || coalesce(trim(p_supplier_inv), '') || '"' || case when v_pdc is distinct from b.pdc_date or v_cno is distinct from b.cheque_no then ', cheque ' || coalesce(v_cno, '-') || ' dated ' || coalesce(v_pdc::text, '-') else '' end;
  update public.bills set supplier = v_name, amount = v_amt, discount = v_disc, terms = v_terms,
         supplier_inv = coalesce(trim(p_supplier_inv), ''), remarks = coalesce(p_remarks, ''), pdc_date = v_pdc, cheque_no = v_cno,
         discount_date = case when v_disc <= 0 then null when v_disc is distinct from b.discount then private.shop_today() else b.discount_date end
   where id = p_id;
  perform private.log_activity('Bill edited', 'Bill ' || b.no || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

-- Mark a cheque as cleared. p_bank = true: the money leaves the bank now. p_bank = false: the cheque was cashed before the bank
-- balance was entered in Setup, so it only settles the bills and the bank balance is not changed (shown as an "earlier payment").
drop function if exists public.clear_cheque(bigint, date);
create or replace function public.clear_cheque(p_id bigint, p_date date, p_bank boolean default true) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.cheques; v_lines jsonb; v_mid bigint; v_date date := coalesce(p_date, private.shop_today()); r record; v_by text;
begin
  perform private.require_owner();
  perform pg_advisory_xact_lock(727001);
  select * into c from public.cheques where id = p_id for update;
  if not found or c.voided_at is not null then raise exception 'Cheque not found.'; end if;
  if c.cleared_on is not null then raise exception 'This cheque is already marked as cleared.'; end if;
  if v_date > private.shop_today() then raise exception 'The clearing date cannot be in the future.'; end if;
  select jsonb_agg(jsonb_build_object('id', bl.id, 'amount', bb.balance)) into v_lines
    from public.bills bl join private.bill_bal bb on bb.id = bl.id where bl.cheque_id = c.id and bb.balance > 0.005;
  if v_lines is null then raise exception 'There is nothing left to pay on this cheque.'; end if;
  if coalesce(p_bank, true) then
    v_mid := private.do_pay(v_date, c.supplier, 'bank', v_lines, 'Cheque');
    update public.movements set note = 'Cheque ' || c.no || ' to ' || c.supplier || ' cleared' where id = v_mid;
  else
    select name into v_by from public.profiles where id = auth.uid();
    for r in select (x->>'id')::bigint as id, (x->>'amount')::numeric as amount from jsonb_array_elements(v_lines) x loop
      insert into public.movements(date, from_acct, to_acct, amount, kind, note, method, by_name, created_by)
      values (v_date, 'other', 'supplier', r.amount, 'import', 'Cheque ' || c.no || ' to ' || c.supplier || ' (cashed before the bank balance was entered)', 'Cheque', coalesce(v_by, ''), auth.uid())
      returning id into v_mid;
      insert into public.allocations(movement_id, bill_id, amount) values (v_mid, r.id, r.amount);
    end loop;
  end if;
  update public.cheques set cleared_on = v_date where id = c.id;
  perform private.log_activity('Cheque cleared', 'Cheque ' || c.no || ' to ' || c.supplier || ' cleared on ' || v_date || case when coalesce(p_bank, true) then '' else ' (earlier payment, bank balance not changed)' end, c.amount);
  return v_mid;
end $$;

-- ---------------------------------------------------------------- v11: customer/supplier profile details
-- A customer or supplier is still just a name on invoices/bills/cheques. This table only
-- holds their contact details (phone, email, one extra free-text field), keyed by the
-- same name comparison the rest of the system uses (case and extra spaces ignored).
-- update_party is the one way to edit them: it also renames the party on every
-- invoice/bill/cheque (and the system-written payment notes) so history stays attached,
-- and it refuses a name another party of the same kind already has (no silent merging).
create table if not exists public.parties (
  kind text not null check (kind in ('customer', 'supplier')),
  name_key text not null,
  name text not null,
  phone text not null default '',
  email text not null default '',
  extra text not null default '',
  updated_at timestamptz not null default now(),
  primary key (kind, name_key)
);
alter table public.parties enable row level security;
drop policy if exists owner_read on public.parties;
create policy owner_read on public.parties for select to authenticated using (public.is_owner());

create or replace function private.party_key(p_name text) returns text
language sql immutable as $$
  select lower(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'))
$$;

create or replace function public.update_party(p_kind text, p_old_name text, p_name text,
  p_phone text default '', p_email text default '', p_extra text default '')
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_new text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_old_key text := private.party_key(p_old_name);
  v_new_key text := private.party_key(p_name);
  v_exists boolean;
begin
  perform private.require_owner();
  perform pg_advisory_xact_lock(727001);           -- same lock as money entries, so a rename cannot race a new sale/bill
  if p_kind not in ('customer', 'supplier') then raise exception 'Choose a customer or a supplier.'; end if;
  if v_new = '' then raise exception 'Enter a name.'; end if;
  if p_kind = 'customer' and lower(v_new) in ('walk-in', 'walk in', 'walkin', 'cash customer') then
    raise exception 'That name is used for sales with no customer name. Enter the customer''s real name.';
  end if;
  if p_kind = 'customer' then
    select exists (select 1 from public.invoices where private.party_key(customer) = v_old_key)
        or exists (select 1 from public.parties where kind = 'customer' and name_key = v_old_key) into v_exists;
  else
    select exists (select 1 from public.bills where private.party_key(supplier) = v_old_key)
        or exists (select 1 from public.cheques where private.party_key(supplier) = v_old_key)
        or exists (select 1 from public.parties where kind = 'supplier' and name_key = v_old_key) into v_exists;
  end if;
  if not v_exists then raise exception '% % not found.', initcap(p_kind), trim(coalesce(p_old_name, '')); end if;
  if v_new_key <> v_old_key then
    if p_kind = 'customer' then
      select exists (select 1 from public.invoices where private.party_key(customer) = v_new_key)
          or exists (select 1 from public.parties where kind = 'customer' and name_key = v_new_key) into v_exists;
    else
      select exists (select 1 from public.bills where private.party_key(supplier) = v_new_key)
          or exists (select 1 from public.cheques where private.party_key(supplier) = v_new_key)
          or exists (select 1 from public.parties where kind = 'supplier' and name_key = v_new_key) into v_exists;
    end if;
    if v_exists then
      raise exception 'A % called % already exists. Pick a different name, or open that % to edit them instead.', p_kind, v_new, p_kind;
    end if;
  end if;

  if p_kind = 'customer' then
    -- payment notes the system wrote for this customer's invoices follow the new name
    update public.movements m set note = 'Payment from ' || v_new
     where private.party_key(substring(m.note from 14)) = v_old_key and m.note like 'Payment from %'
       and exists (select 1 from public.allocations a join public.invoices i on i.id = a.invoice_id
                    where a.movement_id = m.id and private.party_key(i.customer) = v_old_key);
    update public.movements m set note = left(m.note, length(m.note) - length(sp.name)) || v_new
      from (select distinct customer as name from public.invoices where private.party_key(customer) = v_old_key) sp
     where right(m.note, length(sp.name) + 2) = ', ' || sp.name and m.note like '% sale %'
       and exists (select 1 from public.allocations a join public.invoices i on i.id = a.invoice_id
                    where a.movement_id = m.id and private.party_key(i.customer) = v_old_key);
    update public.invoices set customer = v_new where private.party_key(customer) = v_old_key;
  else
    update public.movements m set note =
      case
        when m.note = 'Payment to ' || sp.name then 'Payment to ' || v_new
        when m.note = 'Payment to ' || sp.name || ' (from Yusuf''s cash)' then 'Payment to ' || v_new || ' (from Yusuf''s cash)'
        when m.note = 'Payment to ' || sp.name || ' (from Hunaid''s cash)' then 'Payment to ' || v_new || ' (from Hunaid''s cash)'
        when m.note like 'Cheque %' and right(m.note, length(sp.name) + 12) = ' to ' || sp.name || ' cleared'
          then left(m.note, length(m.note) - length(sp.name) - 8) || v_new || ' cleared'
        when m.note like 'Cheque %' and right(m.note, length(sp.name) + 49) = ' to ' || sp.name || ' (cashed before the bank balance was entered)'
          then left(m.note, length(m.note) - length(sp.name) - 45) || v_new || ' (cashed before the bank balance was entered)'
        else m.note
      end
      from (select distinct supplier as name from public.bills where private.party_key(supplier) = v_old_key
            union select distinct supplier from public.cheques where private.party_key(supplier) = v_old_key) sp
     where exists (select 1 from public.allocations a join public.bills b on b.id = a.bill_id
                    where a.movement_id = m.id and private.party_key(b.supplier) = v_old_key);
    update public.bills set supplier = v_new where private.party_key(supplier) = v_old_key;
    update public.cheques set supplier = v_new where private.party_key(supplier) = v_old_key;
  end if;

  delete from public.parties where kind = p_kind and name_key = v_old_key and v_old_key <> v_new_key;
  insert into public.parties(kind, name_key, name, phone, email, extra, updated_at)
  values (p_kind, v_new_key, v_new, trim(coalesce(p_phone, '')), trim(coalesce(p_email, '')), trim(coalesce(p_extra, '')), now())
  on conflict (kind, name_key) do update
    set name = excluded.name, phone = excluded.phone, email = excluded.email, extra = excluded.extra, updated_at = now();
  perform private.log_activity(initcap(p_kind) || ' details updated',
    case when v_new_key <> v_old_key or trim(coalesce(p_old_name, '')) <> v_new
         then trim(coalesce(p_old_name, '')) || ' is now ' || v_new else v_new end, null);
  return v_new;
end $$;

revoke all on public.parties from anon, authenticated;
grant select on public.parties to authenticated;
revoke execute on function public.update_party(text, text, text, text, text, text) from public, anon;
grant execute on function public.update_party(text, text, text, text, text, text) to authenticated;
do $$ begin
  begin execute 'alter publication supabase_realtime add table public.parties';
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- Live updates for the dashboard on every device
do $$ declare t text; begin
  foreach t in array array['movements','invoices','bills','closed_days','statement_lines','loan_payments','loans'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

-- ---------------------------------------------------------------- v13: employee limits
-- The accountant (employee) may only add new entries for today (create an invoice,
-- take a payment from a customer, enter an expense), close today, and read today's
-- register. He cannot edit or delete anything, and he cannot pay a supplier —
-- supplier payments are for owners only. The functions below used to let the
-- accountant edit/delete today's sales and customer payments and pay suppliers
-- from the till; they are owner-only now, so the rules hold even if the functions
-- are called directly, bypassing the screen.

-- Edit a sale: owners only.
create or replace function public.edit_invoice(
  p_id bigint, p_customer text, p_amount numeric, p_discount numeric, p_terms int, p_remarks text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; v_paid numeric; v_amt numeric := round(p_amount, 2); v_disc numeric := round(coalesce(p_discount, 0), 2);
        v_name text := private.canon_name('customer', p_customer); v_bal numeric; v_type text; v_terms int; v_before text; v_after text;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if i.voided_at is not null then raise exception 'This sale is cancelled and cannot be edited.'; end if;
  if exists (select 1 from public.closed_days where date = i.date) then raise exception 'That day (%) is closed. Reopen it first to edit this sale.', i.date; end if;
  if coalesce(v_amt, 0) <= 0 then raise exception 'Enter the sale amount.'; end if;
  if v_disc < 0 then raise exception 'The discount cannot be negative.'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.allocations where invoice_id = p_id;
  v_bal := round(v_amt - v_disc - v_paid, 2);
  if v_bal < -0.005 then
    raise exception '% has already been received on this sale. The amount after discount cannot be less than that. Reverse a payment first if it was wrong.', v_paid; end if;
  v_type := i.type; v_terms := coalesce(p_terms, i.terms, 0);
  if v_bal > 0.005 then
    if v_name = 'Cash customer' then raise exception 'Enter the customer''s name. A sale that is not paid in full is followed up by name.'; end if;
    v_type := 'Credit';
  end if;
  if v_type <> 'Credit' then v_terms := 0; end if;
  v_before := i.customer || ', ' || i.amount || ' less ' || i.discount || ' discount, ' || i.terms || ' days';
  v_after  := v_name || ', ' || v_amt || ' less ' || v_disc || ' discount, ' || v_terms || ' days';
  update public.invoices set customer = v_name, amount = v_amt, discount = v_disc, type = v_type, terms = v_terms,
         remarks = coalesce(p_remarks, ''),
         discount_date = case when v_disc <= 0 then null when v_disc is distinct from i.discount then private.shop_today() else i.discount_date end
   where id = p_id;
  perform private.log_activity('Sale edited', 'Invoice ' || i.no || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

-- Delete (cancel) a sale: owners only.
create or replace function public.void_sale(p_id bigint, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i public.invoices; r record;
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for cancelling this sale.'; end if;
  select * into i from public.invoices where id = p_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if i.voided_at is not null then raise exception 'This sale is already cancelled.'; end if;
  if exists (select 1 from public.allocations a where a.invoice_id = p_id and exists (select 1 from public.allocations o where o.movement_id = a.movement_id and o.invoice_id is distinct from p_id)) then
    raise exception 'A payment on this sale also settled other invoices. Reverse that payment first, then cancel the sale.'; end if;
  for r in select distinct movement_id from public.allocations where invoice_id = p_id loop
    perform private.do_reverse(r.movement_id, 'Sale ' || i.no || ' cancelled: ' || trim(p_reason));
  end loop;
  update public.invoices set voided_at = now(), void_reason = trim(p_reason) where id = p_id;
  perform private.log_activity('Sale cancelled', 'Invoice ' || i.no || ', ' || i.customer || '. Reason: ' || trim(p_reason), i.amount);
end $$;

-- Delete an entry: owners only.
create or replace function public.reverse_entry(p_id bigint, p_reason text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for deleting this entry.'; end if;
  return private.do_reverse(p_id, p_reason);
end $$;

-- Edit an entry: owners only.
create or replace function public.edit_entry(
  p_id bigint, p_date date, p_amount numeric, p_note text, p_category text, p_account text, p_method text, p_reason text
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.movements; v_amt numeric := round(p_amount, 2); v_from text; v_to text; v_n int; v_a public.allocations; v_bal numeric;
        v_cat text; v_method text; v_note text; a text; v_before text; v_after text;
begin
  perform private.require_owner();
  perform pg_advisory_xact_lock(727001);
  if coalesce(trim(p_reason), '') = '' then raise exception 'Enter the reason for the change.'; end if;
  select * into m from public.movements where id = p_id for update;
  if not found then raise exception 'Entry not found.'; end if;
  if m.kind not in ('receipt','payment','expense','take','deposit','return','spend','withdraw','bank_in','bank_out','loan') then
    raise exception 'This kind of entry cannot be edited. Delete it and enter it again.'; end if;
  if m.reversal_of is not null or exists (select 1 from public.movements r where r.reversal_of = m.id) then raise exception 'This entry was already deleted.'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above zero.'; end if;
  if p_date is null then raise exception 'Pick a date.'; end if;
  if p_date > private.shop_today() then raise exception 'The date cannot be in the future.'; end if;
  v_from := m.from_acct; v_to := m.to_acct;
  if coalesce(p_account, '') <> '' then
    if m.kind in ('expense','payment') and m.from_acct in ('till','bank','ownerA','ownerB') then
      if p_account not in ('till','bank','ownerA','ownerB') then raise exception 'Choose where the money came from.'; end if;
      v_from := p_account;
    elsif m.kind = 'receipt' and m.to_acct in ('till','bank') then
      if p_account not in ('till','bank') then raise exception 'Choose where the money was received.'; end if;
      v_to := p_account;
    end if;
  end if;
  if (m.from_acct = 'till' or m.to_acct = 'till') and exists (select 1 from public.closed_days where date = m.date) then
    raise exception 'The day of this entry (%) is closed. An owner must reopen it first.', m.date; end if;
  if (v_from = 'till' or v_to = 'till') and exists (select 1 from public.closed_days where date = p_date) then
    raise exception 'The new date (%) is closed. An owner must reopen it first.', p_date; end if;
  if v_amt <> m.amount then
    if m.kind = 'loan' then raise exception 'A loan repayment follows the loan. Delete it and enter it again, or edit the loan.'; end if;
    select count(*) into v_n from public.allocations where movement_id = m.id;
    if v_n > 1 then raise exception 'This payment settled several invoices or bills, so its amount cannot be changed. Delete it and enter it again.'; end if;
    if v_n = 1 then
      select * into v_a from public.allocations where movement_id = m.id;
      if v_a.invoice_id is not null then select balance into v_bal from private.invoice_bal where id = v_a.invoice_id;
      else select balance into v_bal from private.bill_bal where id = v_a.bill_id; end if;
      if round(v_bal + v_a.amount - v_amt, 2) < -0.005 then
        raise exception 'That is % more than the % still needs. The most this payment can be is %.', to_char(round(v_amt - v_a.amount - v_bal, 2), 'FM999,999,990.00'),
          case when v_a.invoice_id is not null then 'invoice' else 'bill' end, to_char(round(v_bal + v_a.amount, 2), 'FM999,999,990.00'); end if;
      update public.allocations set amount = v_amt where id = v_a.id;
    end if;
  end if;
  v_cat := case when m.kind in ('expense','spend') and p_category in ('Direct','Indirect','Miscellaneous','Daily') then p_category else m.category end;
  v_note := coalesce(nullif(trim(p_note), ''), m.note);
  v_method := case when v_from = 'bank' or v_to = 'bank' then coalesce(nullif(p_method, ''), m.method) else null end;
  if v_method is not null and v_method not in ('Transfer','Cheque','POS') then raise exception 'Choose transfer, cheque or card.'; end if;
  v_before := m.date || ', ' || m.amount || ', ' || m.from_acct || ' to ' || m.to_acct || ', "' || m.note || '"';
  v_after  := p_date || ', ' || v_amt || ', ' || v_from || ' to ' || v_to || ', "' || v_note || '"';
  update public.movements set date = p_date, amount = v_amt, from_acct = v_from, to_acct = v_to, note = v_note, category = v_cat, method = v_method where id = p_id;
  update public.loan_payments set date = p_date where movement_id = p_id;
  for a in select distinct x from unnest(array[m.from_acct, m.to_acct, v_from, v_to]) x where x in ('till','ownerA','ownerB','bank') loop
    if private.acct_balance(a) < -0.005 then
      raise exception '% would go below zero with this change.', case a when 'till' then 'The shop till' when 'ownerA' then 'Yusuf' when 'ownerB' then 'Hunaid' else 'The bank' end; end if;
  end loop;
  perform private.log_activity('Entry edited', m.kind || ': was ' || v_before || '; now ' || v_after || '. Reason: ' || trim(p_reason), v_amt);
end $$;

-- Pay a supplier from the till: owners only. (Taking a payment FROM a customer,
-- acct_receive, stays open to the accountant.)
create or replace function public.acct_pay_supplier(p_supplier text, p_lines jsonb)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.require_owner();
  return private.do_pay(private.shop_today(), p_supplier, 'till', p_lines, null);
end $$;

revoke execute on function public.edit_invoice(bigint, text, numeric, numeric, int, text, text) from public, anon;
revoke execute on function public.void_sale(bigint, text) from public, anon;
revoke execute on function public.reverse_entry(bigint, text) from public, anon;
revoke execute on function public.edit_entry(bigint, date, numeric, text, text, text, text, text) from public, anon;
grant execute on function public.edit_invoice(bigint, text, numeric, numeric, int, text, text) to authenticated;
grant execute on function public.void_sale(bigint, text) to authenticated;
grant execute on function public.reverse_entry(bigint, text) to authenticated;
grant execute on function public.edit_entry(bigint, date, numeric, text, text, text, text, text) to authenticated;
revoke execute on function public.acct_pay_supplier(text, jsonb) from public, anon;
grant execute on function public.acct_pay_supplier(text, jsonb) to authenticated;
