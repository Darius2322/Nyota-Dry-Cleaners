-- Customer accounts: unique usernames, changeable passwords, sessions, admin reset.
-- A NULL password_hash means "the password is the phone number".

create table if not exists public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  full_name text not null,
  phone_normalized text not null,
  email text,
  password_hash text,
  must_change boolean not null default false,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists customer_accounts_username_key on public.customer_accounts (lower(username));
create index if not exists customer_accounts_phone_idx on public.customer_accounts (phone_normalized);

create table if not exists public.customer_sessions (
  token_hash text primary key,
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '12 hours'
);

-- No policies: only the functions below can read or write these.
alter table public.customer_accounts enable row level security;
alter table public.customer_sessions enable row level security;

alter table public.service_requests add column if not exists customer_id uuid references public.customer_accounts(id) on delete set null;

create or replace function public.new_username(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  base text := btrim(left(regexp_replace(regexp_replace(coalesce(p_name,''), '[^A-Za-z0-9 ._-]', '', 'g'), '\s+', ' ', 'g'), 26));
  candidate text; n int := 1;
begin
  if length(base) < 3 or base !~ '[A-Za-z]' or base ~* '^(kdc|nyt)' then base := btrim('Customer ' || base); end if;
  candidate := base;
  while exists (select 1 from customer_accounts where lower(username) = lower(candidate)) loop
    n := n + 1; candidate := base || ' ' || n;
  end loop;
  return candidate;
end $$;

create or replace function public.link_customer_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.customer_id is null and coalesce(new.phone_normalized,'') <> '' then
    select id into new.customer_id from customer_accounts
      where phone_normalized = new.phone_normalized and lower(btrim(full_name)) = lower(btrim(new.customer_name))
      order by created_at limit 1;
    if new.customer_id is null then
      insert into customer_accounts (username, full_name, phone_normalized, email)
      values (new_username(new.customer_name), btrim(new.customer_name), new.phone_normalized, nullif(lower(btrim(coalesce(new.email,''))),''))
      returning id into new.customer_id;
    end if;
  end if;
  return new;
end $$;

-- "zz" so it runs after the trigger that normalizes the phone number
drop trigger if exists zz_link_customer on public.service_requests;
create trigger zz_link_customer before insert on public.service_requests
  for each row execute function public.link_customer_account();

-- Existing customers: one account per phone + name
do $$
declare r record; v_id uuid;
begin
  for r in select phone_normalized p, lower(btrim(customer_name)) n,
      (array_agg(btrim(customer_name) order by created_at))[1] full_name,
      (array_agg(nullif(lower(btrim(email)),'') order by created_at desc) filter (where nullif(btrim(email),'') is not null))[1] email
    from service_requests where customer_id is null and coalesce(phone_normalized,'') <> ''
    group by 1,2 order by min(created_at)
  loop
    insert into customer_accounts (username, full_name, phone_normalized, email)
    values (new_username(r.full_name), r.full_name, r.p, r.email) returning id into v_id;
    update service_requests set customer_id = v_id where phone_normalized = r.p and lower(btrim(customer_name)) = r.n;
  end loop;
end $$;

create or replace function public.customer_password_ok(a public.customer_accounts, p_password text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select case when a.password_hash is null
    then coalesce(length(regexp_replace(p_password,'\D','','g')),0) >= 9 and normalize_kenyan_phone(p_password) = a.phone_normalized
    else crypt(coalesce(p_password,''), a.password_hash) = a.password_hash end
$$;

create or replace function public.customer_session_id(p_token text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select customer_id from customer_sessions
  where token_hash = encode(digest(coalesce(p_token,''), 'sha256'), 'hex') and expires_at > now()
$$;

-- Matches a username, phone number, request number or email to accounts
create or replace function public.customer_find(p_identifier text) returns setof public.customer_accounts
language plpgsql stable security definer set search_path = public as $$
declare
  v text := lower(regexp_replace(btrim(coalesce(p_identifier,'')), '\s+', ' ', 'g'));
  c text := upper(regexp_replace(coalesce(p_identifier,''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v = '' then return; end if;
  if c ~ '^(KDC|NYT)[0-9]{5,}$' then
    return query select a.* from customer_accounts a join service_requests s on s.customer_id = a.id
      where s.public_request_number = 'KDC-' || substr(c,4,4) || '-' || substr(c,8);
  elsif v ~ '^\+?[0-9 ()-]{9,}$' then
    return query select a.* from customer_accounts a where a.phone_normalized = normalize_kenyan_phone(v);
  elsif v like '%@%' then
    return query select a.* from customer_accounts a where lower(a.email) = v;
  else
    return query select a.* from customer_accounts a where lower(a.username) = v;
  end if;
end $$;

create or replace function public.customer_sign_in(p_identifier text, p_password text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  a customer_accounts; ids uuid[] := '{}'; matches uuid[] := '{}'; locked boolean := false; v_token text;
begin
  for a in select * from customer_find(p_identifier) loop
    if a.locked_until > now() then locked := true; continue; end if;
    ids := ids || a.id;
    if customer_password_ok(a, p_password) then matches := matches || a.id; end if;
  end loop;
  if cardinality(matches) = 1 then
    update customer_accounts set failed_attempts = 0, locked_until = null where id = matches[1];
    delete from customer_sessions where expires_at < now();
    v_token := encode(gen_random_bytes(32), 'hex');
    insert into customer_sessions (token_hash, customer_id) values (encode(digest(v_token,'sha256'),'hex'), matches[1]);
    return jsonb_build_object('token', v_token);
  elsif cardinality(matches) > 1 then
    return jsonb_build_object('error', 'Several people use this number. Sign in with your username or request number.');
  end if;
  update customer_accounts set
      failed_attempts = case when failed_attempts >= 7 then 0 else failed_attempts + 1 end,
      locked_until = case when failed_attempts >= 7 then now() + interval '15 minutes' else locked_until end
    where id = any(ids);
  return jsonb_build_object('error', case when locked then 'Too many wrong tries. Wait 15 minutes or ask us to reset your password.'
    else 'Wrong sign-in details. Check them and try again.' end);
end $$;

create or replace function public.customer_me(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a customer_accounts;
begin
  select * into a from customer_accounts where id = customer_session_id(p_token);
  if not found then return null; end if;
  return jsonb_build_object(
    'account', jsonb_build_object('username', a.username, 'name', a.full_name, 'phone', '0' || substr(a.phone_normalized, 4),
      'email', a.email, 'must_change', a.must_change, 'phone_is_password', a.password_hash is null),
    'requests', case when a.must_change then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'public_request_number', sr.public_request_number, 'customer_name', sr.customer_name,
        'service_name', s.name, 'custom_service', sr.custom_service, 'quantity_approx', sr.quantity_approx,
        'fulfillment_type', sr.fulfillment_type, 'pickup_area', sr.pickup_area, 'pickup_now', sr.pickup_now, 'status', sr.status,
        'payment_status', sr.payment_status, 'amount', sr.amount, 'return_method', sr.return_method, 'created_at', sr.created_at,
        'timeline', coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'created_at', h.created_at) order by h.created_at)
          from request_status_history h where h.request_id = sr.id and h.customer_visible), '[]'::jsonb)
      ) order by sr.created_at desc)
      from service_requests sr left join services s on s.id = sr.service_id where sr.customer_id = a.id), '[]'::jsonb) end);
end $$;

create or replace function public.customer_sign_out(p_token text) returns void
language sql security definer set search_path = public, extensions as $$
  delete from customer_sessions where token_hash = encode(digest(coalesce(p_token,''),'sha256'),'hex')
$$;

create or replace function public.customer_save_profile(p_token text, p_current text, p_username text, p_name text, p_phone text, p_email text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  a customer_accounts;
  v_user text := btrim(regexp_replace(coalesce(p_username,''), '\s+', ' ', 'g'));
  v_name text := btrim(coalesce(p_name,''));
  v_phone text := normalize_kenyan_phone(coalesce(p_phone,''));
  v_email text := nullif(lower(btrim(coalesce(p_email,''))), '');
begin
  select * into a from customer_accounts where id = customer_session_id(p_token) and not must_change;
  if not found then return 'Please sign in again.'; end if;
  if a.locked_until > now() then return 'Too many wrong tries. Wait 15 minutes.'; end if;
  if not customer_password_ok(a, p_current) then
    update customer_accounts set failed_attempts = case when failed_attempts >= 7 then 0 else failed_attempts + 1 end,
      locked_until = case when failed_attempts >= 7 then now() + interval '15 minutes' end where id = a.id;
    return 'Your current password is wrong.';
  end if;
  if v_user !~ '^[A-Za-z0-9 ._-]{3,30}$' or v_user !~ '[A-Za-z]' or v_user ~* '^(kdc|nyt)' then
    return 'Username: 3 to 30 letters or numbers, with at least one letter.';
  end if;
  if exists (select 1 from customer_accounts where lower(username) = lower(v_user) and id <> a.id) then return 'That username is taken. Try another.'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then return 'Enter your name (2 to 80 letters).'; end if;
  if coalesce(v_phone,'') !~ '^254[0-9]{9}$' then return 'Enter a valid phone number.'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return 'Enter a valid email address.'; end if;
  update customer_accounts set username = v_user, full_name = v_name, phone_normalized = v_phone, email = v_email where id = a.id;
  update service_requests set customer_name = v_name, phone_display = btrim(p_phone), phone_normalized = v_phone where customer_id = a.id;
  return 'ok';
end $$;

create or replace function public.customer_password_problem(p text) returns text
language sql immutable as $$
  select case when length(coalesce(p,'')) < 4 or length(p) > 64 then 'Use 4 to 64 characters.'
    when lower(p) = 'kings@001' then 'Choose something other than the default password.' end
$$;

create or replace function public.customer_set_password(p_token text, p_current text, p_new text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare a customer_accounts;
begin
  select * into a from customer_accounts where id = customer_session_id(p_token);
  if not found then return 'Please sign in again.'; end if;
  -- after an admin reset they have only just typed the default password
  if not a.must_change and not customer_password_ok(a, p_current) then return 'Your current password is wrong.'; end if;
  if customer_password_problem(p_new) is not null then return customer_password_problem(p_new); end if;
  update customer_accounts set password_hash = crypt(p_new, gen_salt('bf')), must_change = false, failed_attempts = 0
    where id = a.id;
  delete from customer_sessions where customer_id = a.id and token_hash <> encode(digest(p_token,'sha256'),'hex');
  return 'ok';
end $$;

create or replace function public.admin_customer_account(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if current_staff_role() is distinct from 'admin' then return null; end if;
  select jsonb_build_object('username', a.username, 'email', a.email, 'must_change', a.must_change, 'phone_is_password', a.password_hash is null)
    into r from service_requests s join customer_accounts a on a.id = s.customer_id where s.id = p_request_id;
  return r;
end $$;

create or replace function public.admin_reset_customer_password(p_request_id uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if current_staff_role() is distinct from 'admin' then return 'Only an admin can reset passwords.'; end if;
  select customer_id into v_id from service_requests where id = p_request_id;
  if v_id is null then return 'This request has no customer account.'; end if;
  update customer_accounts set password_hash = crypt('Kings@001', gen_salt('bf')), must_change = true,
    failed_attempts = 0, locked_until = null where id = v_id;
  delete from customer_sessions where customer_id = v_id;
  insert into activity_logs (actor_id, actor_label, action, target_table, target_id)
    select p.id, p.full_name, 'customer_password_reset', 'service_requests', p_request_id from profiles p where p.id = auth.uid();
  return 'ok';
end $$;

revoke execute on function public.new_username(text), public.link_customer_account(),
  public.customer_password_ok(public.customer_accounts, text), public.customer_session_id(text), public.customer_find(text),
  public.admin_customer_account(uuid), public.admin_reset_customer_password(uuid)
  from public, anon, authenticated;
grant execute on function public.admin_customer_account(uuid), public.admin_reset_customer_password(uuid) to authenticated;
