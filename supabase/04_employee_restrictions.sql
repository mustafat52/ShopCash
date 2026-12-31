-- Shop Cash upgrade: employee (accountant) limits — he can make entries, create
-- invoices, take payments from customers and enter expenses, but he cannot edit or
-- delete anything, and he cannot pay a supplier (owners only).
-- Run this ONCE in Supabase > SQL Editor > New query > Run, on an existing database
-- (after 03_party_profiles.sql if that has not been run yet; the two do not depend on
-- each other). A fresh database does not need it: schema.sql already includes it.
-- Safe to run again.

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
