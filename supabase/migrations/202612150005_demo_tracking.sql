begin;

create or replace function public.assign_demo_tracking()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.is_test and new.payment_mode='sepay_sandbox' and new.status='paid'
    and new.shipping_carrier in ('GHTK BBS · Demo','Ahamove · Demo')
    and nullif(btrim(new.tracking_number),'') is null then
  new.tracking_number:=case new.shipping_carrier when 'GHTK BBS · Demo' then 'DEMO-GHTK-' else 'DEMO-AHA-' end || new.payment_code;
 end if;
 return new;
end $$;

create trigger assign_demo_tracking before update of status on public.orders
for each row when (old.status is distinct from new.status) execute function public.assign_demo_tracking();

revoke all on function public.assign_demo_tracking() from public,anon,authenticated;
commit;
