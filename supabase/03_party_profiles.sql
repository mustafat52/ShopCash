-- Shop Cash upgrade: customer/supplier profile details (phone, email, extra) and renaming.
-- Run this ONCE in Supabase > SQL Editor > New query > Run, on an existing database.
-- (A fresh database does not need it: schema.sql already includes it. Safe to run again.)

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
