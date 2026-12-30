create or replace function public.generate_request_number() returns text language plpgsql as $$
declare
  candidate text;
  yr text := to_char(now(), 'YYYY');
begin
  loop
    candidate := 'KDC-' || yr || '-' || lpad(floor(random() * 999999)::text, 6, '0');
    exit when not exists (select 1 from public.service_requests where public_request_number = candidate);
  end loop;
  return candidate;
end;
$$;
update public.service_requests set public_request_number = 'KDC' || substring(public_request_number from 4) where public_request_number like 'NYT-%';
