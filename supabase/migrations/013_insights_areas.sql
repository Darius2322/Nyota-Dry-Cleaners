-- Visitor counting, worker profiles, and areas closed for pickup.

create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  visitor uuid not null,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists site_visits_time_idx on public.site_visits (created_at);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor, path, created_at);
alter table public.site_visits enable row level security; -- no policies: only the functions below touch it

create or replace function public.log_visit(p_visitor uuid, p_path text) returns void
language sql security definer set search_path = public as $$
  insert into site_visits (visitor, path)
  select p_visitor, p_path
  where p_visitor is not null
    and p_path in ('/','/services','/booking','/track','/gallery','/reviews','/about','/pickup-delivery','/contact','/faq','/privacy','/terms')
    -- one count per page per visitor every 30 minutes
    and not exists (select 1 from site_visits v where v.visitor = p_visitor and v.path = p_path and v.created_at > now() - interval '30 minutes')
$$;

create or replace function public.admin_visit_stats(p_days int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_since timestamptz;
begin
  if current_staff_role() is distinct from 'admin' then return null; end if;
  -- whole days in Kenyan time, today included
  v_since := case when p_days is null then '-infinity'::timestamptz
    else (date_trunc('day', now() at time zone 'Africa/Nairobi') - make_interval(days => p_days - 1)) at time zone 'Africa/Nairobi' end;
  return jsonb_build_object(
    'visitors', (select count(distinct visitor) from site_visits where created_at >= v_since),
    'views', (select count(*) from site_visits where created_at >= v_since),
    'today', (select count(distinct visitor) from site_visits where (created_at at time zone 'Africa/Nairobi')::date = (now() at time zone 'Africa/Nairobi')::date),
    'returning', (select count(*) from (select visitor from site_visits where created_at >= v_since group by visitor
      having count(distinct (created_at at time zone 'Africa/Nairobi')::date) > 1) r),
    'booked_page', (select count(distinct visitor) from site_visits where created_at >= v_since and path = '/booking'),
    'since', (select min(created_at) from site_visits),
    'per_day', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'visitors', visitors, 'views', views) order by day) from (
        select (created_at at time zone 'Africa/Nairobi')::date as day, count(distinct visitor) as visitors, count(*) as views
        from site_visits where created_at >= v_since group by 1 order by 1 desc limit 60) d), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'views', views) order by views desc) from (
        select path, count(*) as views from site_visits where created_at >= v_since group by path) p), '[]'::jsonb));
end $$;

-- Last seen
alter table public.profiles add column if not exists last_seen_at timestamptz;
create or replace function public.staff_seen() returns void
language sql security definer set search_path = public as $$
  update profiles set last_seen_at = now() where id = auth.uid() and is_active
$$;

create or replace function public.admin_worker(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p profiles; v_email text; v_sign_in timestamptz;
begin
  if current_staff_role() is distinct from 'admin' then return null; end if;
  select * into p from profiles where id = p_id and role in ('worker','manager');
  if not found then return null; end if;
  select email, last_sign_in_at into v_email, v_sign_in from auth.users where id = p_id;
  return jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'role', p.role, 'is_active', p.is_active,
    'email', v_email, 'created_at', p.created_at, 'last_seen_at', p.last_seen_at, 'last_sign_in_at', v_sign_in,
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'public_request_number', s.public_request_number,
        'customer_name', s.customer_name, 'phone', s.phone_display, 'status', s.status, 'created_at', s.created_at,
        'amount', s.amount, 'payment_status', s.payment_status, 'assigned', s.assigned_worker_id = p_id,
        'collected', s.collected_by = p_id, 'delivered', s.delivered_by = p_id) order by s.created_at desc)
      from service_requests s where s.assigned_worker_id = p_id or s.collected_by = p_id or s.delivered_by = p_id), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'created_at', a.created_at) order by a.created_at desc)
      from (select action, created_at from activity_logs where actor_id = p_id order by created_at desc limit 30) a), '[]'::jsonb));
end $$;

-- Areas the business does not pick up from. Empty constituency = the whole county.
create table if not exists public.blocked_areas (
  county text not null,
  constituency text not null default '',
  primary key (county, constituency)
);
alter table public.blocked_areas enable row level security;
drop policy if exists "anyone reads blocked areas" on public.blocked_areas;
create policy "anyone reads blocked areas" on public.blocked_areas for select using (true);
drop policy if exists "admin manages blocked areas" on public.blocked_areas;
create policy "admin manages blocked areas" on public.blocked_areas for all
  using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
grant select on public.blocked_areas to anon, authenticated;
grant insert, update, delete on public.blocked_areas to authenticated;

create or replace function public.reject_blocked_area() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fulfillment_type = 'pickup' and exists (select 1 from blocked_areas) and (
      coalesce(btrim(new.pickup_county), '') = '' or exists (
        select 1 from blocked_areas b where lower(b.county) = lower(btrim(new.pickup_county))
          and (b.constituency = '' or lower(b.constituency) = lower(btrim(coalesce(new.pickup_constituency, '')))))) then
    raise exception 'AREA_BLOCKED';
  end if;
  return new;
end $$;
drop trigger if exists aa_reject_blocked_area on public.service_requests;
create trigger aa_reject_blocked_area before insert on public.service_requests
  for each row execute function public.reject_blocked_area();

revoke execute on function public.admin_visit_stats(int), public.admin_worker(uuid), public.staff_seen() from public, anon, authenticated;
grant execute on function public.admin_visit_stats(int), public.admin_worker(uuid), public.staff_seen() to authenticated;
grant execute on function public.log_visit(uuid, text) to anon, authenticated;
