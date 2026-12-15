begin;

-- Direct checkout is limited to the existing test gateway and free HCMC delivery.
-- Unknown inventory stays unknown; no fabricated quantities or live fulfilment are introduced.
alter function public.quote_checkout_v3(jsonb,jsonb,text,uuid) rename to quote_checkout_v3_review_flow;
create function public.quote_checkout_v3(p_items jsonb,p_delivery jsonb,p_method text default 'sepay_sandbox',p_order uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; direct boolean;
begin
 q:=quote_checkout_v3_review_flow(p_items,p_delivery,p_method,p_order);
 direct:=p_method='sepay_sandbox' and p_delivery->>'method'='delivery' and p_delivery->>'region'='hcm'
  and (q->>'shippingFee')::bigint=0
  and (p_order is null or exists(select 1 from orders where id=p_order and is_test and payment_mode='sepay_sandbox'));
 direct:=coalesce(direct,false);
 return q||jsonb_build_object('directCheckout',direct,'contactForDelivery',not direct,
  'readyToPay',case when direct then not exists(select 1 from jsonb_array_elements(q->'availability') a where a->>'availability'='insufficient') else (q->>'readyToPay')::boolean end,
  'fingerprint',q->>'fingerprint'||'|direct-sandbox:'||direct::text);
end $$;

alter function public.reserve_commerce_order(uuid) rename to reserve_commerce_order_review_flow;
create function public.reserve_commerce_order(p_id uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; ln record; qty integer; available integer;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id for update;
 if not (o.is_test and o.payment_mode='sepay_sandbox' and o.payment_method='sepay_sandbox'
  and o.shipping_method='delivery' and o.shipping_region='hcm' and o.shipping_fee=0) then
  perform reserve_commerce_order_review_flow(p_id);return;
 end if;
 for ln in select product_id,quantity from order_items where order_id=p_id order by product_id loop
  select quantity into qty from inventory where product_id=ln.product_id for update;
  if qty is null then continue;end if;
  select qty-coalesce(sum(r.quantity),0) into available from stock_reservations r
   where r.product_id=ln.product_id and r.order_id<>p_id and r.state='held' and (r.expires_at is null or r.expires_at>now());
  if available<ln.quantity then raise exception 'STOCK_CHANGED';end if;
  insert into stock_reservations values(p_id,ln.product_id,ln.quantity,'held',o.expires_at)
   on conflict(order_id,product_id) do update set quantity=excluded.quantity,state='held',expires_at=excluded.expires_at;
 end loop;
end $$;

alter function public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) rename to create_order_v3_review_flow;
create function public.create_order_v3(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; result jsonb; o orders%rowtype; ln jsonb; cfg jsonb; expiry timestamptz;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 select * into o from orders where checkout_request_id=p_request_id;
 if found then
  -- Validate owner and request digest before returning an existing reservation.
  result:=create_order_v3_review_flow(p_user_id,p_customer,p_items,p_delivery,p_method,p_expected,p_request_id);
  if result->>'orderState' not in('awaiting_details','ready_for_review') then return result;end if;
 end if;
 q:=quote_checkout_v3(p_items,p_delivery,p_method,o.id);
 if not (q->>'directCheckout')::boolean then raise exception 'CONTACT_FOR_DELIVERY';end if;
 if q->>'fingerprint' is distinct from p_expected then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
 if not (q->>'readyToPay')::boolean then raise exception 'STOCK_CHANGED';end if;
 result:=create_order_v3_review_flow(p_user_id,p_customer,p_items,p_delivery,p_method,p_expected,p_request_id);
 -- A retry of an existing test checkout can continue without creating a duplicate order.
 if result->>'orderState' in('awaiting_details','ready_for_review') then
  select * into o from orders where id=(result->>'orderId')::uuid and user_id=p_user_id for update;
  if not found or not o.is_test or o.payment_mode<>'sepay_sandbox' or o.status<>'pending' then raise exception 'ORDER_LOCKED';end if;
  select config into cfg from store_promotions where id;
  expiry:=now()+interval '30 minutes';
  if (q->>'savings')::bigint>0 then expiry:=least(expiry,(cfg->>'endsAt')::timestamptz);end if;
  for ln in select * from jsonb_array_elements(q->'lines') loop
   update order_items set unit_price=(ln->>'price')::bigint,original_unit_price=(ln->>'base')::bigint,
    promotion_savings=(ln->>'saving')::bigint,promotion_id=ln->>'promotionId'
    where order_id=o.id and product_id=(ln->>'productId')::bigint;
  end loop;
  update orders set order_state='awaiting_payment',total=(q->>'finalTotal')::bigint,
   subtotal_before_discounts=(q->>'before')::bigint,promotion_savings=(q->>'savings')::bigint,
   shipping_fee=0,expires_at=expiry,revision=revision+1 where id=o.id;
  perform reserve_commerce_order(o.id);
  insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user_id,'direct_test_payment',jsonb_build_object('isTest',true));
  result:=commerce_order_result(o.id);
 end if;
 return result;
end $$;

revoke all on function public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid), public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid), public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) to service_role;
commit;
