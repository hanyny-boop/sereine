begin;

create or replace function public.create_order_with_carrier_v3(
 p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; chosen text; label text;
begin
 chosen:=case when p_delivery ? 'ghnFee' then 'ghn' else p_delivery->>'carrier' end;
 if chosen is null or chosen not in ('ghn','ghtk','ahamove') or
    (chosen<>'ghn' and jsonb_typeof(p_delivery->'carrierFee') is distinct from 'number') then
  raise exception 'CONTACT_FOR_DELIVERY';
 end if;
 label:=case chosen when 'ghn' then 'GHN' when 'ghtk' then 'GHTK BBS' else 'Ahamove' end;
 if p_delivery->'demo'='true'::jsonb then label:=label||' · Demo';end if;
 result:=create_order_v3(p_user_id,p_customer,p_items,p_delivery,p_method,p_expected,p_request_id);
 if result ? 'orderId' then
  update orders set shipping_carrier=label
  where id=(result->>'orderId')::uuid and user_id=p_user_id and shipping_carrier is null;
  result:=result||jsonb_build_object('shippingCarrier',chosen);
 end if;
 return result;
end $$;

revoke all on function public.create_order_with_carrier_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.create_order_with_carrier_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) to service_role;
commit;
