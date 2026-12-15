begin;
select pg_advisory_xact_lock(20261022,1);
update public.products set price=1000 where (id,slug) in
 ((100092,'aura-sofa-01'),(100061,'aura-armchair-01'),(100051,'amber-dining-table-01'));
do $$begin
 if exists(select 1 from products where id in(100092,100061,100051)) and
 (select count(*) from products where id in(100092,100061,100051) and price=1000)<>3
 then raise exception 'CHECK_PRODUCT_IDS';end if;
end $$;
update public.store_promotions set config=jsonb_set(config,'{productIds}',
 (select coalesce(jsonb_agg(v order by pos),'[]') from jsonb_array_elements(config->'productIds') with ordinality a(v,pos)
 where v::text not in ('100092','100061','100051'))),revision=revision+1
 where id and exists(select 1 from public.products where id in(100092,100061,100051) and price=1000);
create or replace function public.exam_checkout(p_user uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_expected text,p_request uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; subtotal bigint; fee bigint; o orders%rowtype; fingerprint text; digest text; carrier text;
begin
 perform pg_advisory_xact_lock(20261022,1);
 perform expire_commerce_orders();
 if p_user is null or jsonb_array_length(p_items) not between 1 and 3 or exists(
  select 1 from jsonb_array_elements(p_items) x where (x->>'product_id')::bigint not in(100092,100061,100051)
 ) then raise exception 'INVALID_PRODUCT';end if;
 q:=quote_test_checkout_v3(p_items,p_delivery,'sepay_sandbox',null);
 if not coalesce((q->>'directCheckout')::boolean,false) then raise exception 'CONTACT_FOR_DELIVERY';end if;
 fee:=(q->>'shippingFee')::bigint;
 if fee is null or fee not between 0 and 100000000 then raise exception 'INVALID_FEE';end if;
 carrier:=coalesce(q->>'shippingCarrier','store');
 if exists(select 1 from jsonb_array_elements(q->'lines') l where (l->>'price')::bigint<>1000 or (l->>'base')::bigint<>1000)
 then raise exception 'INVALID_PRODUCT';end if;
 subtotal:=(q->>'merchandiseTotal')::bigint;
 fingerprint:=q->>'fingerprint'||'|exam:'||md5(p_delivery::text);
 q:=q||jsonb_build_object('fingerprint',fingerprint);
 if p_request is null then return q;end if;
 digest:=md5(jsonb_build_object('customer',p_customer,'items',p_items,'delivery',p_delivery,'purpose','live_exam')::text);
 select * into o from orders where checkout_request_id=p_request;
 if found then
  if o.user_id is distinct from p_user or o.shipping_method<>'exam' or o.request_fingerprint is distinct from digest then raise exception 'REQUEST_CONFLICT';end if;
  return commerce_order_result(o.id)||jsonb_build_object('checkoutSource',o.checkout_source);
 end if;
 if fingerprint is distinct from p_expected then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
 if (select count(*) from orders where user_id=p_user and shipping_method='exam' and created_at>now()-interval '1 day')>=12 then raise exception 'TOO_MANY_OPEN_ORDERS';end if;
 insert into orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,
 checkout_request_id,payment_mode,is_test,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,shipping_carrier,payment_method,expires_at,request_fingerprint,checkout_source)
 values(p_user,trim(p_customer->>'name'),p_customer->>'phone',p_customer->>'email',p_customer->>'address',left(coalesce(p_customer->>'note',''),1000),subtotal+fee,'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),subtotal,
 p_request,'sepay_live',false,3,'awaiting_payment','exam',p_delivery->>'region',fee,upper(carrier)||' · Demo','sepay_live',now()+interval '30 minutes',digest,case when p_customer->>'checkout_source'='cart' then 'cart' else 'buy_now' end) returning * into o;
 insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price) select o.id,(l->>'productId')::bigint,(l->>'quantity')::int,(l->>'price')::bigint,(l->>'base')::bigint
 from jsonb_array_elements(q->'lines') l;
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user,'order_created',jsonb_build_object('isTest',false,'simulatedDelivery',true,'shippingFee',fee));
 return commerce_order_result(o.id)||jsonb_build_object('checkoutSource',o.checkout_source);
end $$;
revoke all on function public.exam_checkout(uuid,jsonb,jsonb,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.exam_checkout(uuid,jsonb,jsonb,jsonb,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
