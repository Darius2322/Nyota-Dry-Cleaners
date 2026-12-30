-- Customer sign-in: request number OR name, with the phone number as password.
-- Returns every request made with that phone number.
create or replace function public.customer_portal(p_identifier text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := public.normalize_kenyan_phone(coalesce(p_phone, ''));
  v_id text := lower(btrim(coalesce(p_identifier, '')));
begin
  if v_id = '' or coalesce(length(v_phone), 0) < 9 then return null; end if;
  if not exists (
    select 1 from service_requests where phone_normalized = v_phone
      and (lower(public_request_number) = v_id or lower(btrim(customer_name)) = v_id)
  ) then return null; end if;

  return (
    select jsonb_agg(jsonb_build_object(
      'public_request_number', sr.public_request_number, 'customer_name', sr.customer_name,
      'service_name', s.name, 'custom_service', sr.custom_service, 'quantity_approx', sr.quantity_approx,
      'fulfillment_type', sr.fulfillment_type, 'pickup_area', sr.pickup_area, 'pickup_date', sr.pickup_date,
      'pickup_time', sr.pickup_time, 'pickup_now', sr.pickup_now, 'status', sr.status,
      'payment_status', sr.payment_status, 'amount', sr.amount, 'return_method', sr.return_method,
      'created_at', sr.created_at, 'completed_at', sr.completed_at,
      'timeline', coalesce((select jsonb_agg(jsonb_build_object('status', h.status, 'created_at', h.created_at) order by h.created_at)
        from request_status_history h where h.request_id = sr.id and h.customer_visible), '[]'::jsonb)
    ) order by sr.created_at desc)
    from service_requests sr left join services s on s.id = sr.service_id
    where sr.phone_normalized = v_phone
  );
end; $$;

-- Lets a signed-in customer correct their name or phone number.
create or replace function public.customer_update_profile(p_identifier text, p_phone text, p_new_name text, p_new_phone text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_old text := public.normalize_kenyan_phone(coalesce(p_phone, ''));
  v_new text := public.normalize_kenyan_phone(coalesce(p_new_phone, ''));
  v_name text := btrim(coalesce(p_new_name, ''));
begin
  if public.customer_portal(p_identifier, p_phone) is null then return 'Please sign in again.'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then return 'Enter your name (2 to 80 letters).'; end if;
  if coalesce(v_new, '') !~ '^254[0-9]{9}$' then return 'Enter a valid phone number.'; end if;
  if v_new <> v_old and exists (select 1 from service_requests where phone_normalized = v_new) then
    return 'That number already has requests. Contact us to merge them.';
  end if;
  update service_requests
     set customer_name = v_name, phone_display = btrim(p_new_phone), phone_normalized = v_new
   where phone_normalized = v_old;
  return 'ok';
end; $$;

grant execute on function public.customer_portal(text, text) to anon, authenticated;
grant execute on function public.customer_update_profile(text, text, text, text) to anon, authenticated;
