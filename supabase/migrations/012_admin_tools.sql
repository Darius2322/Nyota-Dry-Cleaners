-- Default passwords, admin customer tools, saved pickup details, new-order alerts.

create table if not exists public.app_settings (key text primary key, value text not null);
alter table public.app_settings enable row level security;
drop policy if exists "admin manages app settings" on public.app_settings;
create policy "admin manages app settings" on public.app_settings for all
  using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
grant select, insert, update on public.app_settings to authenticated;
insert into public.app_settings (key, value) values
  ('staff_default_password', 'Staff@kings001'), ('customer_default_password', 'Kings@001')
  on conflict (key) do nothing;

alter table public.customer_accounts add column if not exists saved_details jsonb;

create or replace function public.customer_default_password() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select value from app_settings where key = 'customer_default_password' and length(value) >= 4), 'Kings@001')
$$;

create or replace function public.customer_password_problem(p text) returns text
language sql stable security definer set search_path = public as $$
  select case when length(coalesce(p,'')) < 4 or length(p) > 64 then 'Use 4 to 64 characters.'
    when lower(p) = lower(customer_default_password()) then 'Choose something other than the default password.' end
$$;

create or replace function public.admin_customers() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if current_staff_role() is distinct from 'admin' then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.last_order desc nulls last) from (
    select a.id, a.username, a.full_name as name, '0' || substr(a.phone_normalized, 4) as phone, a.email, a.created_at,
      count(s.id) as orders, max(s.created_at) as last_order,
      coalesce(sum(s.amount) filter (where s.payment_status = 'paid'), 0) as paid,
      coalesce(sum(s.amount) filter (where s.payment_status <> 'paid' and s.status <> 'cancelled'), 0) as owed
    from customer_accounts a left join service_requests s on s.customer_id = a.id group by a.id
  ) x), '[]'::jsonb);
end $$;

create or replace function public.admin_customer(p_account uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a customer_accounts;
begin
  if current_staff_role() is distinct from 'admin' then return null; end if;
  select * into a from customer_accounts where id = p_account;
  if not found then return null; end if;
  return jsonb_build_object('id', a.id, 'username', a.username, 'name', a.full_name, 'phone', '0' || substr(a.phone_normalized, 4),
    'email', a.email, 'must_change', a.must_change, 'phone_is_password', a.password_hash is null,
    'saved_details', a.saved_details, 'created_at', a.created_at,
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'public_request_number', s.public_request_number,
        'customer_name', s.customer_name, 'status', s.status, 'created_at', s.created_at, 'amount', s.amount,
        'payment_status', s.payment_status, 'pickup_now', s.pickup_now,
        'service_name', coalesce(sv.name, s.custom_service)) order by s.created_at desc)
      from service_requests s left join services sv on sv.id = s.service_id where s.customer_id = a.id), '[]'::jsonb));
end $$;

create or replace function public.admin_update_account(p_account uuid, p_username text, p_name text, p_phone text, p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user text := btrim(regexp_replace(coalesce(p_username,''), '\s+', ' ', 'g'));
  v_name text := btrim(coalesce(p_name,''));
  v_phone text := normalize_kenyan_phone(coalesce(p_phone,''));
  v_email text := nullif(lower(btrim(coalesce(p_email,''))), '');
begin
  if current_staff_role() is distinct from 'admin' then return 'Only an admin can do this.'; end if;
  if v_user !~ '^[A-Za-z0-9 ._-]{3,30}$' or v_user !~ '[A-Za-z]' or v_user ~* '^(kdc|nyt)' then
    return 'Username: 3 to 30 letters or numbers, with at least one letter.';
  end if;
  if exists (select 1 from customer_accounts where lower(username) = lower(v_user) and id <> p_account) then return 'That username is taken.'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then return 'Enter a name (2 to 80 letters).'; end if;
  if coalesce(v_phone,'') !~ '^254[0-9]{9}$' then return 'Enter a valid phone number.'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'Enter a valid email address.'; end if;
  update customer_accounts set username = v_user, full_name = v_name, phone_normalized = v_phone, email = v_email where id = p_account;
  if not found then return 'Customer not found.'; end if;
  update service_requests set customer_name = v_name, phone_display = btrim(p_phone), phone_normalized = v_phone where customer_id = p_account;
  insert into activity_logs (actor_id, actor_label, action, target_table, target_id)
    select p.id, p.full_name, 'customer_updated', 'customer_accounts', p_account from profiles p where p.id = auth.uid();
  return 'ok';
end $$;

create or replace function public.admin_reset_account(p_account uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
begin
  if current_staff_role() is distinct from 'admin' then return 'Only an admin can reset passwords.'; end if;
  update customer_accounts set password_hash = crypt(customer_default_password(), gen_salt('bf')), must_change = true,
    failed_attempts = 0, locked_until = null where id = p_account;
  if not found then return 'Customer not found.'; end if;
  delete from customer_sessions where customer_id = p_account;
  insert into activity_logs (actor_id, actor_label, action, target_table, target_id)
    select p.id, p.full_name, 'customer_password_reset', 'customer_accounts', p_account from profiles p where p.id = auth.uid();
  return 'ok';
end $$;

-- the screen that is live today still calls this one
create or replace function public.admin_reset_customer_password(p_request_id uuid) returns text
language sql security definer set search_path = public as $$
  select admin_reset_account((select customer_id from service_requests where id = p_request_id))
$$;

-- Saved pickup details
create or replace function public.clean_details(p jsonb) returns jsonb
language sql immutable as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 3000 then null else p end
$$;

-- Right after booking: tells that customer how to sign in
create or replace function public.booking_sign_in_info(p_request_number text, p_phone text) returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object('username', a.username, 'phone_is_password', a.password_hash is null)
  from service_requests s join customer_accounts a on a.id = s.customer_id
  where s.public_request_number = p_request_number and s.phone_normalized = normalize_kenyan_phone(p_phone)
    and s.created_at > now() - interval '1 hour'
$$;

create or replace function public.remember_booking(p_request_number text, p_phone text, p_details jsonb) returns void
language sql security definer set search_path = public as $$
  update customer_accounts set saved_details = clean_details(p_details)
  where clean_details(p_details) is not null and id = (
    select customer_id from service_requests where public_request_number = p_request_number
      and phone_normalized = normalize_kenyan_phone(p_phone) and created_at > now() - interval '10 minutes')
$$;

create or replace function public.customer_save_details(p_token text, p_details jsonb) returns text
language plpgsql security definer set search_path = public as $$
begin
  update customer_accounts set saved_details = clean_details(p_details) where id = customer_session_id(p_token) and not must_change;
  return case when found then 'ok' else 'Please sign in again.' end;
end $$;

create or replace function public.customer_saved_details(p_token text) returns jsonb
language sql security definer set search_path = public as $$
  select saved_details from customer_accounts where id = customer_session_id(p_token) and not must_change
$$;

-- A notification for every new order
create or replace function public.notify_new_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (type, title, body, related_request_id) values (
    case when new.pickup_now then 'pickup_now' else 'new_request' end,
    case when new.pickup_now then 'Pickup wanted now: ' else 'New order: ' end || new.customer_name,
    new.public_request_number, new.id);
  return new;
end $$;
drop trigger if exists zz_notify_new_request on public.service_requests;
create trigger zz_notify_new_request after insert on public.service_requests
  for each row execute function public.notify_new_request();

-- Without this the admin could never mark general notifications as read
drop policy if exists "admin updates all notifications" on public.notifications;
create policy "admin updates all notifications" on public.notifications for update
  using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');

-- Live updates in the admin
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['notifications','service_requests','feedback_messages'] loop
      if to_regclass('public.' || t) is not null and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- The old sign-in ignored passwords
drop function if exists public.customer_update_profile(text, text, text, text);
drop function if exists public.customer_portal(text, text);

revoke execute on function public.admin_customers(), public.admin_customer(uuid), public.admin_update_account(uuid, text, text, text, text),
  public.admin_reset_account(uuid), public.admin_reset_customer_password(uuid), public.customer_default_password() from public, anon, authenticated;
grant execute on function public.admin_customers(), public.admin_customer(uuid), public.admin_update_account(uuid, text, text, text, text),
  public.admin_reset_account(uuid), public.admin_reset_customer_password(uuid) to authenticated;
