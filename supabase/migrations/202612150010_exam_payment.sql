begin;
-- Retire the unused digital offer. Preserve historical records.
update public.products set active=false,purchase_enabled=false where catalog_source='palette' and id in(910001,910002,910003);
revoke execute on function public.create_palette_order(uuid,bigint,uuid,text,text) from service_role;

create function public.exam_checkout(p_user uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_expected text,p_request uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; pid bigint; fee bigint; o orders%rowtype; fingerprint text; digest text; carrier text;
begin
 perform pg_advisory_xact_lock(20261022,1);
 perform expire_commerce_orders();
 pid:=(p_items->0->>'product_id')::bigint;
 if p_user is null or pid is null or pid not in(100092,100061,100051) or jsonb_array_length(p_items)<>1
  or (p_items->0->>'quantity')::int is distinct from 1 then raise exception 'INVALID_PRODUCT';end if;
 q:=quote_test_checkout_v3(p_items,p_delivery,'sepay_sandbox',null);
 if not coalesce((q->>'directCheckout')::boolean,false) then raise exception 'CONTACT_FOR_DELIVERY';end if;
 fee:=(q->>'shippingFee')::bigint;
 if fee is null or fee not between 0 and 100000000 then raise exception 'INVALID_FEE';end if;
 carrier:=coalesce(q->>'shippingCarrier','store');
 fingerprint:=pid||':1:1000:1000:|shipping:'||fee||'|exam:'||md5(p_delivery::text);
 q:=q||jsonb_build_object('fingerprint',fingerprint,'readyToPay',true,'stockReady',true,'before',1000,'savings',0,'total',1000,'merchandiseTotal',1000,
 'finalTotal',1000+fee,'lines',jsonb_build_array(jsonb_build_object('productId',pid,'quantity',1,'base',1000,'price',1000,'saving',0,'onSale',false)));
 if p_request is null then return q;end if;
 digest:=md5(jsonb_build_object('customer',p_customer,'items',p_items,'delivery',p_delivery,'purpose','live_exam')::text);
 select * into o from orders where checkout_request_id=p_request;
 if found then
  if o.user_id is distinct from p_user or o.shipping_method<>'exam' or o.request_fingerprint is distinct from digest then raise exception 'REQUEST_CONFLICT';end if;
  return commerce_order_result(o.id);
 end if;
 if fingerprint is distinct from p_expected then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
 if (select count(*) from orders where user_id=p_user and shipping_method='exam' and created_at>now()-interval '1 day')>=12 then raise exception 'TOO_MANY_OPEN_ORDERS';end if;
 insert into orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,
 checkout_request_id,payment_mode,is_test,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,shipping_carrier,payment_method,expires_at,request_fingerprint,checkout_source)
 values(p_user,trim(p_customer->>'name'),p_customer->>'phone',p_customer->>'email',p_customer->>'address',left(coalesce(p_customer->>'note',''),1000),1000+fee,'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),1000,
 p_request,'sepay_live',false,3,'awaiting_payment','exam',p_delivery->>'region',fee,upper(carrier)||' · Demo','sepay_live',now()+interval '30 minutes',digest,'buy_now') returning * into o;
 insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price) values(o.id,pid,1,1000,1000);
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user,'order_created',jsonb_build_object('isTest',false,'simulatedDelivery',true,'shippingFee',fee));
 return commerce_order_result(o.id);
end $$;
revoke all on function public.exam_checkout(uuid,jsonb,jsonb,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.exam_checkout(uuid,jsonb,jsonb,jsonb,text,uuid) to service_role;

create function public.guard_exam_delivery() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.shipping_method='exam' and (new.fulfillment_status not in ('unconfirmed','on_hold') or new.tracking_number is not null)
 then raise exception 'ORDER_LOCKED';end if;
 return new;
end $$;
create trigger guard_exam_delivery before update on public.orders for each row execute function public.guard_exam_delivery();
notify pgrst,'reload schema';
commit;
