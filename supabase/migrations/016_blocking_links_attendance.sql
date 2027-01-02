-- Customer blocking, automatic messages, short links, staff time and profiles.

-- ---------- Blocking ----------
alter table public.customer_accounts add column if not exists blocked boolean not null default false;
alter table public.customer_accounts add column if not exists blocked_reason text;
alter table public.customer_accounts add column if not exists blocked_at timestamptz;

create or replace function public.set_customer_blocked(p_account uuid, p_blocked boolean, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not has_permission('customers.manage') then return 'You are not allowed to block customers.'; end if;
  update customer_accounts set blocked = p_blocked,
    blocked_reason = case when p_blocked then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end,
    blocked_at = case when p_blocked then now() end where id = p_account;
  if not found then return 'Customer not found.'; end if;
  if p_blocked then delete from customer_sessions where customer_id = p_account; end if;
  insert into activity_logs (actor_id, actor_label, action, target_table, target_id)
    select p.id, p.full_name, case when p_blocked then 'customer_blocked' else 'customer_unblocked' end, 'customer_accounts', p_account
    from profiles p where p.id = auth.uid();
  return 'ok';
end $$;

-- A blocked number cannot book. Staff adding a request by hand are not stopped.
create or replace function public.reject_blocked_customer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_staff_role() is null and exists (select 1 from customer_accounts
      where blocked and phone_normalized = normalize_kenyan_phone(coalesce(nullif(new.phone_normalized, ''), new.phone_display))) then
    raise exception 'CUSTOMER_BLOCKED';
  end if;
  return new;
end $$;
drop trigger if exists ab_reject_blocked_customer on public.service_requests;
create trigger ab_reject_blocked_customer before insert on public.service_requests
  for each row execute function public.reject_blocked_customer();

do $$
declare def text;
begin
  def := pg_get_functiondef('public.customer_sign_in(text,text)'::regprocedure);
  if position('a.blocked' in def) = 0 then
    execute replace(def, 'if a.locked_until > now()', 'if a.blocked then continue; end if; if a.locked_until > now()');
  end if;
  def := pg_get_functiondef('public.admin_customers()'::regprocedure);
  if position('a.blocked' in def) = 0 then
    execute replace(def, 'a.email, a.created_at,', 'a.email, a.created_at, a.blocked, a.blocked_reason,');
  end if;
  def := pg_get_functiondef('public.admin_customer(uuid)'::regprocedure);
  if position('a.blocked' in def) = 0 then
    execute replace(def, '''saved_details'', a.saved_details,', '''saved_details'', a.saved_details, ''blocked'', a.blocked, ''blocked_reason'', a.blocked_reason,');
  end if;
end $$;

-- ---------- Short links ----------
alter table public.service_requests add column if not exists share_code text;
create unique index if not exists service_requests_share_code_key on public.service_requests (share_code);

create or replace function public.new_share_code() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text; bytes bytea;
begin
  loop
    bytes := gen_random_bytes(7);
    select string_agg(substr(alphabet, get_byte(bytes, i) % length(alphabet) + 1, 1), '') into code from generate_series(0, 6) i;
    exit when not exists (select 1 from service_requests where share_code = code);
  end loop;
  return code;
end $$;

create or replace function public.set_share_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.share_code := new_share_code();
  return new;
end $$;
drop trigger if exists ac_set_share_code on public.service_requests;
create trigger ac_set_share_code before insert on public.service_requests
  for each row execute function public.set_share_code();

do $$
declare r record;
begin
  for r in select id from service_requests where share_code is null loop
    update service_requests set share_code = new_share_code() where id = r.id;
  end loop;
end $$;

-- A short link only opens the sign-in screen with the request number filled in.
create or replace function public.resolve_share_code(p_code text) returns text
language sql stable security definer set search_path = public as $$
  select public_request_number from service_requests where share_code = p_code
$$;

-- Short addresses inside the staff app (first 8 characters of an id).
create or replace function public.resolve_short_id(p_kind text, p_short text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare lo uuid; hi uuid; v uuid;
begin
  if current_staff_role() is null or p_short !~ '^[0-9a-f]{8}$' then return null; end if;
  lo := (p_short || '-0000-0000-0000-000000000000')::uuid;
  hi := (p_short || '-ffff-ffff-ffff-ffffffffffff')::uuid;
  if p_kind = 'request' then select id into v from service_requests where id between lo and hi limit 1;
  elsif p_kind = 'customer' then select id into v from customer_accounts where id between lo and hi limit 1;
  elsif p_kind = 'worker' then select id into v from profiles where id between lo and hi limit 1;
  end if;
  return v;
end $$;

do $$
declare def text := pg_get_functiondef('public.customer_me(text)'::regprocedure);
begin
  if position('share_code' in def) = 0 then
    execute replace(def, '''return_method'', sr.return_method,', '''share_code'', sr.share_code, ''return_method'', sr.return_method,');
  end if;
end $$;

insert into app_settings (key, value) values ('site_url', 'https://kings-dry-cleaners.vercel.app') on conflict do nothing;

-- ---------- Automatic messages ----------
create table if not exists public.auto_messages (
  event text primary key,
  enabled boolean not null default false,
  body text not null check (length(btrim(body)) between 1 and 600),
  position int not null default 0
);
alter table public.auto_messages enable row level security;
drop policy if exists "read auto messages" on auto_messages;
create policy "read auto messages" on auto_messages for select using (has_permission('messages.send'));
drop policy if exists "edit auto messages" on auto_messages;
create policy "edit auto messages" on auto_messages for update using (has_permission('messages.send')) with check (has_permission('messages.send'));
grant select, update on auto_messages to authenticated;

insert into auto_messages (event, position, body) values
  ('booked', 1, 'Hello {name}, we have received your request {number}. Track it here: {link}'),
  ('confirmed', 2, 'Hello {name}, your request {number} is confirmed.'),
  ('picked_up', 3, 'Hello {name}, we have received your clothes. Track them here: {link}'),
  ('processing', 4, 'Hello {name}, your clothes are now being cleaned.'),
  ('ready', 5, 'Hello {name}, your clothes are ready. {link}'),
  ('completed', 6, 'Thank you {name} for choosing King''s Dry Cleaners.'),
  ('paid', 7, 'Hello {name}, we have received your payment of KES {amount} for {number}. Thank you.')
on conflict do nothing;

create or replace function public.queue_auto_message(p_event text, r public.service_requests)
returns void language plpgsql security definer set search_path = public as $$
declare v_body text; v_link text;
begin
  select body into v_body from auto_messages where event = p_event and enabled;
  if not found or coalesce(btrim(r.phone_display), '') = '' then return; end if;
  v_link := coalesce((select value from app_settings where key = 'site_url'), '') || '/t/' || coalesce(r.share_code, '');
  v_body := replace(replace(replace(replace(v_body, '{name}', coalesce(r.customer_name, 'customer')),
    '{number}', coalesce(r.public_request_number, '')), '{amount}', coalesce(r.amount::text, '0')), '{link}', v_link);
  insert into messages (sender_id, sender_name, recipient_name, phone, body)
    values (null, 'Automatic', r.customer_name, r.phone_display, left(v_body, 1000));
exception when others then
  raise warning 'auto message not saved: %', sqlerrm; -- never stop a booking
end $$;

create or replace function public.auto_message_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform queue_auto_message('booked', new);
  else
    if new.status is distinct from old.status then perform queue_auto_message(new.status, new); end if;
    if new.payment_status = 'paid' and old.payment_status is distinct from 'paid' then perform queue_auto_message('paid', new); end if;
  end if;
  return new;
end $$;
drop trigger if exists zz_auto_message on public.service_requests;
create trigger zz_auto_message after insert or update of status, payment_status on public.service_requests
  for each row execute function public.auto_message_trigger();

-- ---------- Staff profile, time, breaks and days off ----------
alter table public.profiles add column if not exists off_days smallint[] not null default '{}';
alter table public.profiles add column if not exists emergency_contact text;
alter table public.profiles add column if not exists address text;

insert into permissions (key, description) values ('staff.manage', 'See the team''s time and set days off') on conflict do nothing;

create table if not exists public.staff_sessions (
  id bigint generated always as identity primary key,
  profile_id uuid not null references profiles(id) on delete cascade,
  signed_in_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  signed_out_at timestamptz
);
create index if not exists staff_sessions_person on public.staff_sessions (profile_id, signed_in_at desc);
create table if not exists public.staff_breaks (
  id bigint generated always as identity primary key,
  profile_id uuid not null references profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  note text
);
create unique index if not exists staff_breaks_one_open on public.staff_breaks (profile_id) where ended_at is null;
create table if not exists public.staff_leave (
  profile_id uuid not null references profiles(id) on delete cascade,
  day date not null,
  note text,
  primary key (profile_id, day)
);
-- no policies: only the functions below read or write these
alter table public.staff_sessions enable row level security;
alter table public.staff_breaks enable row level security;
alter table public.staff_leave enable row level security;

-- Called every two minutes by the staff app. An hour of silence starts a new sign in.
create or replace function public.staff_seen() returns void
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  update profiles set last_seen_at = now() where id = auth.uid() and is_active;
  if not found then return; end if;
  update staff_sessions set last_active_at = now()
    where id = (select id from staff_sessions where profile_id = auth.uid() and signed_out_at is null order by signed_in_at desc limit 1)
      and last_active_at > now() - interval '1 hour'
    returning id into v_id;
  if v_id is null then insert into staff_sessions (profile_id) values (auth.uid()); end if;
end $$;

create or replace function public.staff_sign_out() returns void
language plpgsql security definer set search_path = public as $$
begin
  update staff_sessions set signed_out_at = now(), last_active_at = now() where profile_id = auth.uid() and signed_out_at is null;
  update staff_breaks set ended_at = now() where profile_id = auth.uid() and ended_at is null;
end $$;

create or replace function public.set_break(p_on boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  if current_staff_role() is null then return 'Please sign in again.'; end if;
  if p_on then
    insert into staff_breaks (profile_id, note) values (auth.uid(), nullif(left(btrim(coalesce(p_note, '')), 120), ''))
      on conflict (profile_id) where ended_at is null do nothing;
  else
    update staff_breaks set ended_at = now() where profile_id = auth.uid() and ended_at is null;
  end if;
  return 'ok';
end $$;

-- working / break / off / paused
create or replace function public.staff_state(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when not p.is_active then 'paused'
    when extract(dow from now() at time zone 'Africa/Nairobi')::int = any(p.off_days)
      or exists (select 1 from staff_leave l where l.profile_id = p.id and l.day = (now() at time zone 'Africa/Nairobi')::date) then 'off'
    when exists (select 1 from staff_breaks b where b.profile_id = p.id and b.ended_at is null
      and b.started_at > now() - interval '12 hours') then 'break'
    else 'working' end
  from profiles p where p.id = p_id
$$;

-- People on a break or a day off are skipped when jobs are handed out.
create or replace function public.pick_free_worker()
returns uuid language sql security definer set search_path = public as $$
  select p.id from profiles p
  left join service_requests s on s.assigned_worker_id = p.id and s.status not in ('completed', 'cancelled')
  where p.role = 'worker' and p.is_active and staff_state(p.id) = 'working'
  group by p.id order by count(s.id), max(s.created_at) nulls first, p.created_at limit 1
$$;

create or replace function public.staff_states() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when current_staff_role() is null then '{}'::jsonb else
    coalesce((select jsonb_object_agg(id, staff_state(id)) from profiles where role <> 'admin'), '{}'::jsonb) end
$$;

create or replace function public.update_my_profile(p_name text, p_phone text, p_emergency text, p_address text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if current_staff_role() is null then return 'Please sign in again.'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80 then return 'Enter your name (2 to 80 letters).'; end if;
  if btrim(coalesce(p_phone, '')) <> '' and coalesce(normalize_kenyan_phone(p_phone), '') !~ '^254[0-9]{9}$' then return 'Enter a valid phone number.'; end if;
  update profiles set full_name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone, '')), ''),
    emergency_contact = nullif(left(btrim(coalesce(p_emergency, '')), 120), ''),
    address = nullif(left(btrim(coalesce(p_address, '')), 160), '') where id = auth.uid();
  return 'ok';
end $$;

-- The admin, or someone with staff.manage, sets days off. Only the admin sets a manager's.
create or replace function public.can_manage_person(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_staff_role() = 'admin', false) or (has_permission('staff.manage') and p_id <> auth.uid()
    and exists (select 1 from profiles where id = p_id and role = 'worker'))
$$;

create or replace function public.set_off_days(p_id uuid, p_days int[]) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_person(p_id) then return 'You are not allowed to set days off.'; end if;
  update profiles set off_days = coalesce((select array_agg(distinct d order by d) from unnest(p_days) d where d between 0 and 6), '{}')::smallint[]
    where id = p_id;
  return 'ok';
end $$;

create or replace function public.set_leave(p_id uuid, p_day date, p_on boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_person(p_id) then return 'You are not allowed to set days off.'; end if;
  if p_on then
    insert into staff_leave (profile_id, day, note) values (p_id, p_day, nullif(left(btrim(coalesce(p_note, '')), 120), ''))
      on conflict (profile_id, day) do update set note = excluded.note;
  else
    delete from staff_leave where profile_id = p_id and day = p_day;
  end if;
  return 'ok';
end $$;

-- Everything about one person's work: their own, or anyone's for the admin and team managers.
create or replace function public.staff_record(p_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p profiles; v_id uuid := coalesce(p_id, auth.uid());
begin
  if current_staff_role() is null or not (v_id = auth.uid() or has_permission('staff.manage')) then return null; end if;
  select * into p from profiles where id = v_id;
  if not found then return null; end if;
  return jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'role', p.role, 'address', p.address,
    'emergency_contact', p.emergency_contact, 'off_days', to_jsonb(p.off_days), 'created_at', p.created_at,
    'state', staff_state(p.id), 'can_manage', can_manage_person(p.id),
    'email', (select email from auth.users where id = p.id),
    'sessions', coalesce((select jsonb_agg(to_jsonb(x) order by x.signed_in_at desc) from (
      select signed_in_at, last_active_at, signed_out_at from staff_sessions where profile_id = p.id order by signed_in_at desc limit 30) x), '[]'::jsonb),
    'breaks', coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at desc) from (
      select started_at, ended_at, note from staff_breaks where profile_id = p.id order by started_at desc limit 30) x), '[]'::jsonb),
    'leave', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'note', note) order by day) from staff_leave
      where profile_id = p.id and day >= (now() at time zone 'Africa/Nairobi')::date), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select id, public_request_number, customer_name, status, created_at, completed_at,
        coalesce(assigned_worker_id = p.id, false) as assigned, coalesce(collected_by = p.id, false) as collected, coalesce(delivered_by = p.id, false) as delivered
      from service_requests where assigned_worker_id = p.id or collected_by = p.id or delivered_by = p.id order by created_at desc limit 200) x), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select action, created_at from activity_logs where actor_id = p.id order by created_at desc limit 40) x), '[]'::jsonb));
end $$;

create or replace function public.team_overview() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not has_permission('staff.manage') then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'role', p.role, 'phone', p.phone,
      'state', staff_state(p.id), 'last_seen_at', p.last_seen_at,
      'open_jobs', (select count(*) from service_requests s where s.assigned_worker_id = p.id and s.status not in ('completed', 'cancelled')))
      order by p.full_name) from profiles p where p.role <> 'admin'), '[]'::jsonb) end
$$;

revoke all on function public.new_share_code(), public.set_share_code(), public.queue_auto_message(text, public.service_requests),
  public.pick_free_worker(), public.staff_state(uuid), public.can_manage_person(uuid), public.reject_blocked_customer() from public, anon, authenticated;
revoke execute on function public.set_customer_blocked(uuid, boolean, text), public.resolve_short_id(text, text), public.staff_seen(),
  public.staff_sign_out(), public.set_break(boolean, text), public.staff_states(), public.update_my_profile(text, text, text, text),
  public.set_off_days(uuid, int[]), public.set_leave(uuid, date, boolean, text), public.staff_record(uuid), public.team_overview() from public, anon;
grant execute on function public.set_customer_blocked(uuid, boolean, text), public.resolve_short_id(text, text), public.staff_seen(),
  public.staff_sign_out(), public.set_break(boolean, text), public.staff_states(), public.update_my_profile(text, text, text, text),
  public.set_off_days(uuid, int[]), public.set_leave(uuid, date, boolean, text), public.staff_record(uuid), public.team_overview() to authenticated;
grant execute on function public.resolve_share_code(text) to anon, authenticated;
