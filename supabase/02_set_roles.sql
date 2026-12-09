-- Run AFTER creating the users in Supabase > Authentication > Users (Add user, tick "Auto confirm").
-- New users start as 'accountant' (least access). Promote the two owners here.
-- Replace the emails, then Run.

update public.profiles set role = 'owner', name = 'Yusuf' where id = (select id from auth.users where email = 'owner-a@yourshop.com');
update public.profiles set role = 'owner', name = 'Hunaid' where id = (select id from auth.users where email = 'owner-b@yourshop.com');
update public.profiles set role = 'accountant', name = 'Accountant' where id = (select id from auth.users where email = 'accountant@yourshop.com');

-- Optional: shop timezone (used for "today" and the day lock). Default is Asia/Dubai.
-- update public.settings set value = 'Asia/Dubai' where key = 'timezone';

select p.name, p.role, u.email from public.profiles p join auth.users u on u.id = p.id order by p.role, p.name;
