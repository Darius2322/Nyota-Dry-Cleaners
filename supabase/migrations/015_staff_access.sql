-- Per-person access for managers and workers, job assignment, and a message log.

insert into permissions (key, description) values
  ('customers.manage', 'See and edit customer accounts'),
  ('payments.view', 'Payments: amounts and marking paid'),
  ('messages.send', 'Write messages to customers'),
  ('feedback.manage', 'Read and handle feedback')
on conflict do nothing;

create table if not exists public.staff_permissions (
  profile_id uuid not null references profiles(id) on delete cascade,
  permission_key text not null references permissions(key) on delete cascade,
  primary key (profile_id, permission_key)
);
alter table public.staff_permissions enable row level security;
drop policy if exists "admin manages staff permissions" on staff_permissions;
create policy "admin manages staff permissions" on staff_permissions for all
  using (current_staff_role() = 'admin') with check (current_staff_role() = 'admin');
drop policy if exists "staff read own permissions" on staff_permissions;
create policy "staff read own permissions" on staff_permissions for select using (profile_id = auth.uid());

-- A new manager starts with the job-handling permissions; workers start with only their own jobs.
create or replace function public.default_staff_permissions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'manager' and (tg_op = 'INSERT' or old.role is distinct from new.role) then
    insert into staff_permissions (profile_id, permission_key)
    select new.id, k from unnest(array['requests.view_all', 'requests.update_status', 'requests.assign_worker']) k
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists default_staff_permissions on profiles;
create trigger default_staff_permissions after insert or update of role on profiles
  for each row execute function public.default_staff_permissions();

insert into staff_permissions (profile_id, permission_key)
select p.id, k from profiles p, unnest(array['requests.view_all', 'requests.update_status', 'requests.assign_worker']) k
where p.role = 'manager' on conflict do nothing;

create or replace function public.has_permission(perm_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(current_staff_role() = 'admin', false)
    or (current_staff_role() is not null
        and exists (select 1 from staff_permissions sp where sp.profile_id = auth.uid() and sp.permission_key = perm_key))
$$;

-- Who can read and change requests
drop policy if exists "staff can view requests per permission" on service_requests;
create policy "staff can view requests per permission" on service_requests for select using (
  has_permission('requests.view_all') or has_permission('requests.assign_worker') or has_permission('analytics.view')
  or has_permission('payments.view') or (assigned_worker_id = auth.uid() and current_staff_role() is not null));
drop policy if exists "staff can update requests per permission" on service_requests;
create policy "staff can update requests per permission" on service_requests for update using (
  has_permission('requests.update_status') or has_permission('payments.view')
  or (assigned_worker_id = auth.uid() and current_staff_role() is not null))
with check (
  has_permission('requests.update_status') or has_permission('payments.view')
  or (assigned_worker_id = auth.uid() and current_staff_role() is not null));

drop policy if exists "staff view request items" on request_items;
create policy "staff view request items" on request_items for select using (
  exists (select 1 from service_requests sr where sr.id = request_items.request_id));
drop policy if exists "staff manage request items" on request_items;
create policy "staff manage request items" on request_items for update using (has_permission('requests.update_status'));
drop policy if exists "staff view full history" on request_status_history;
create policy "staff view full history" on request_status_history for select using (
  exists (select 1 from service_requests sr where sr.id = request_status_history.request_id));

drop policy if exists "staff can view feedback" on feedback_messages;
create policy "staff can view feedback" on feedback_messages for select using (has_permission('feedback.manage'));
drop policy if exists "staff can update feedback status" on feedback_messages;
create policy "staff can update feedback status" on feedback_messages for update
  using (has_permission('feedback.manage')) with check (has_permission('feedback.manage'));

-- Giving jobs out and touching money need their own permission.
create or replace function public.guard_request_changes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.auto_assign', true), '') = '1' then return new; end if;
  if new.assigned_worker_id is distinct from old.assigned_worker_id and not has_permission('requests.assign_worker') then
    raise exception 'You are not allowed to assign jobs.';
  end if;
  if (new.amount is distinct from old.amount or new.payment_status is distinct from old.payment_status)
     and not (has_permission('requests.update_status') or has_permission('payments.view')) then
    raise exception 'You are not allowed to change payments.';
  end if;
  return new;
end $$;
drop trigger if exists aa_guard_request_changes on service_requests;
create trigger aa_guard_request_changes before update on service_requests
  for each row execute function public.guard_request_changes();

create or replace function public.notify_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_worker_id is not null and new.assigned_worker_id is distinct from old.assigned_worker_id then
    insert into notifications (recipient_id, type, title, body, related_request_id)
    values (new.assigned_worker_id, 'pickup_assigned', 'New job for you: ' || new.customer_name, new.public_request_number, new.id);
  end if;
  return new;
end $$;
drop trigger if exists notify_assignment on service_requests;
create trigger notify_assignment after update of assigned_worker_id on service_requests
  for each row execute function public.notify_assignment();

-- Managers who see all requests get their own copy of each alert (own read/unread).
create or replace function public.copy_notification_to_staff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (recipient_id, type, title, body, related_request_id)
  select p.id, new.type, new.title, new.body, new.related_request_id from profiles p
  where p.is_active and p.role <> 'admin'
    and exists (select 1 from staff_permissions sp where sp.profile_id = p.id and sp.permission_key = 'requests.view_all');
  return new;
end $$;
drop trigger if exists copy_notification_to_staff on notifications;
create trigger copy_notification_to_staff after insert on notifications
  for each row when (new.recipient_id is null and new.recipient_role is null and new.related_request_id is not null)
  execute function public.copy_notification_to_staff();

-- The free worker: fewest open jobs, then whoever has waited longest for one.
create or replace function public.pick_free_worker()
returns uuid language sql security definer set search_path = public as $$
  select p.id from profiles p
  left join service_requests s on s.assigned_worker_id = p.id and s.status not in ('completed', 'cancelled')
  where p.role = 'worker' and p.is_active
  group by p.id order by count(s.id), max(s.created_at) nulls first, p.created_at limit 1
$$;

create or replace function public.give_to_free_worker(p_request uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_worker uuid := pick_free_worker();
begin
  if v_worker is null then return false; end if;
  perform set_config('app.auto_assign', '1', true);
  update service_requests set assigned_worker_id = v_worker where id = p_request and assigned_worker_id is null;
  perform set_config('app.auto_assign', '', true);
  return true;
end $$;

create or replace function public.auto_assign_new_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from app_settings where key = 'auto_assign' and value = 'on') then
    perform give_to_free_worker(new.id);
  end if;
  return new;
end $$;
drop trigger if exists zz_zz_auto_assign on service_requests;
create trigger zz_zz_auto_assign after insert on service_requests
  for each row execute function public.auto_assign_new_request();

insert into app_settings (key, value) values ('auto_assign', 'off') on conflict do nothing;

create or replace function public.get_auto_assign()
returns boolean language sql stable security definer set search_path = public as $$
  select current_staff_role() is not null and exists (select 1 from app_settings where key = 'auto_assign' and value = 'on')
$$;

-- Turning it on also hands out the jobs already waiting. Returns how many.
create or replace function public.set_auto_assign(p_on boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  if current_staff_role() is distinct from 'admin' then raise exception 'Only the admin can change this.'; end if;
  update app_settings set value = case when p_on then 'on' else 'off' end where key = 'auto_assign';
  if p_on then
    for r in select id from service_requests where assigned_worker_id is null and status not in ('completed', 'cancelled') order by created_at loop
      if give_to_free_worker(r.id) then n := n + 1; end if;
    end loop;
  end if;
  return n;
end $$;

create or replace function public.assign_request(p_request uuid, p_worker uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not has_permission('requests.assign_worker') then return 'You are not allowed to assign jobs.'; end if;
  if p_worker is not null and not exists (select 1 from profiles where id = p_worker and is_active and role <> 'admin') then
    return 'That person cannot take jobs.';
  end if;
  update service_requests set assigned_worker_id = p_worker where id = p_request;
  if not found then return 'Request not found.'; end if;
  insert into activity_logs (actor_id, actor_label, action, target_table, target_id, metadata)
    select p.id, p.full_name, 'worker_assigned', 'service_requests', p_request, jsonb_build_object('workerId', p_worker) from profiles p where p.id = auth.uid();
  return 'ok';
end $$;

-- Messages are only recorded until an SMS service is connected.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sender_id uuid default auth.uid() references profiles(id) on delete set null,
  sender_name text,
  recipient_name text,
  phone text not null,
  body text not null check (length(btrim(body)) between 1 and 1000),
  status text not null default 'saved'
);
alter table public.messages enable row level security;
drop policy if exists "read messages" on messages;
create policy "read messages" on messages for select using (has_permission('messages.send'));
drop policy if exists "write messages" on messages;
create policy "write messages" on messages for insert with check (has_permission('messages.send') and sender_id = auth.uid() and status = 'saved');

create or replace function public.message_contacts()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when has_permission('messages.send') then coalesce((select jsonb_agg(jsonb_build_object(
    'id', id, 'name', full_name, 'phone', '0' || substr(phone_normalized, 4)) order by full_name) from customer_accounts), '[]'::jsonb)
  else '[]'::jsonb end
$$;

revoke all on function public.pick_free_worker(), public.give_to_free_worker(uuid) from public, anon, authenticated;

-- Customer and visitor screens follow the same permissions.
do $$
declare f record; def text; key text;
begin
  for f in select oid, proname from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('admin_customer', 'admin_customer_account', 'admin_customers', 'admin_reset_account', 'admin_update_account', 'admin_visit_stats') loop
    key := case when f.proname = 'admin_visit_stats' then 'analytics.view' else 'customers.manage' end;
    def := pg_get_functiondef(f.oid);
    execute replace(def, 'current_staff_role() is distinct from ''admin''', 'not has_permission(''' || key || ''')');
  end loop;
end $$;
