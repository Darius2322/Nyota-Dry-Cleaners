-- Tell the admin when somebody else will collect, and show the customer who they named.

create or replace function public.notify_booked_collector()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if nullif(trim(coalesce(new.collector_name, '')), '') is not null then
    insert into notifications (type, title, related_request_id)
    values ('collector_added', 'Somebody else will collect: '
      || concat_ws(' ', new.collector_name, new.collector_phone) || ' — ' || new.public_request_number, new.id);
  end if;
  return new;
end $$;

drop trigger if exists notify_booked_collector on public.service_requests;
create trigger notify_booked_collector after insert on public.service_requests
  for each row execute function public.notify_booked_collector();

create or replace function public.set_return_preference(
  p_request_number text, p_phone text, p_method text,
  p_collector_name text default null, p_collector_phone text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_collector_name, '')), '');
  v_phone text := nullif(trim(coalesce(p_collector_phone, '')), '');
begin
  if p_method not in ('customer_pickup', 'delivery', 'send_someone') then
    raise exception 'invalid return method';
  end if;
  if p_method = 'send_someone' and v_name is null then return false; end if;

  select id into v_id from service_requests
    where public_request_number = p_request_number
      and phone_normalized = normalize_kenyan_phone(p_phone)
      and status not in ('completed', 'cancelled');
  if not found then return false; end if;

  update service_requests set
    return_method = p_method,
    return_collector_name = case when p_method = 'send_someone' then v_name end,
    return_collector_phone = case when p_method = 'send_someone' then v_phone end,
    return_set_at = now()
  where id = v_id;

  insert into notifications (type, title, related_request_id)
  values ('return_preference_set', case p_method
      when 'send_someone' then 'Somebody else will collect: ' || concat_ws(' ', v_name, v_phone)
      when 'delivery' then 'Customer wants delivery'
      else 'Customer will collect it' end || ' — ' || p_request_number, v_id);
  return true;
end $$;

-- the customer's own screen needs the names to show them
do $$
declare def text := pg_get_functiondef('public.customer_me(text)'::regprocedure);
begin
  if position('collector_name' in def) = 0 then
    execute replace(def, '''return_method'', sr.return_method,',
      '''return_method'', sr.return_method, ''return_collector_name'', sr.return_collector_name, ''collector_name'', sr.collector_name,');
  end if;
end $$;
