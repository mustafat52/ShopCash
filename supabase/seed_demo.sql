-- OPTIONAL: fills an EMPTY database with sample data so you can look around.
-- Do NOT run this on your real books. To remove it afterwards run wipe_demo.sql.
-- It acts as the first owner it finds (run 02_set_roles.sql first). It uses the same functions the app uses,
-- so every rule is applied to the sample data too.
do $$
declare
  v_owner uuid; t date := (now() at time zone coalesce((select value from public.settings where key = 'timezone'), 'Asia/Dubai'))::date;
begin
  select id into v_owner from public.profiles where role = 'owner' order by id limit 1;
  if v_owner is null then raise exception 'Make an owner first (run 02_set_roles.sql).'; end if;
  if exists (select 1 from public.movements) then raise exception 'The database already has entries. This sample is for an empty database only.'; end if;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  perform public.setup_opening(t - 10, 4000, 25000, 25000);
  perform public.set_partner_opening('ownerA', 1500);
  -- sales
  perform public.add_sale(t - 6, '1', 'Walk-in', 'Cash', 1800, null, 1800, 'Cash');
  perform public.add_sale(t - 5, '2', 'Sample Contracting LLC', 'Credit', 6000, 30, 0, 'Bank');
  perform public.add_sale(t - 3, '3', 'Walk-in', 'Cash', 2100, null, 2100, 'Cash');
  perform public.add_sale(t - 2, '4', 'Marina Fitout', 'Credit', 3500, 15, 0, 'Bank');
  perform public.add_sale(t - 1, '5', 'Walk-in', 'POS', 1200, null, 1200, 'Bank');
  -- purchases
  perform public.add_bill(t - 8, 'B1', 'Gulf Trading', 7000, 30, null);
  perform public.add_bill(t - 4, 'B2', 'Al Noor Supplies', 2500, 15, null);
  perform public.pay_bills(t - 3, 'Gulf Trading', 2000, 'bank');
  -- cash with owners
  perform public.move_cash(t - 3, 'take', 'ownerA', 3000, 'Taken home', null);
  perform public.add_expense(t - 2, 'till', 150, 'Daily', 'Cleaning and tea');
  perform public.partner_move(t - 1, 'withdraw', 'ownerB', 400, 'till', 'Personal');
  perform public.add_bank_entry(t - 1, 'charge', 'Bank', 35, 'Account fee', 'Transfer');
  perform public.add_loan('Sample Bank', 60000, 5000, 12, t + 10, 2);
end $$;
