begin;
create or replace function public.quote_checkout_v3(p_items jsonb,p_delivery jsonb,p_method text default 'sepay_sandbox',p_order uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; direct boolean; fee bigint;
begin
 q:=quote_checkout_v3_review_flow(p_items,p_delivery,p_method,p_order);
 direct:=p_method='sepay_sandbox' and p_delivery->>'method'='delivery' and p_delivery->>'region'='hcm'
  and (q->>'shippingFee')::bigint=0
  and (p_order is null or exists(select 1 from orders where id=p_order and is_test and payment_mode='sepay_sandbox'));
 -- Only new sandbox orders may use the server-computed GHN rate.
 if p_order is null and p_method='sepay_sandbox' and p_delivery->>'method'='delivery'
    and p_delivery->>'region'='domestic' and p_delivery->>'ward' ~ '^[1-9][0-9]*$'
    and length(trim(p_delivery->>'address')) between 12 and 300
    and jsonb_typeof(p_delivery->'ghnFee')='number' then
  fee:=(p_delivery->>'ghnFee')::bigint;
  if fee not between 0 and 100000000 then raise exception 'INVALID_FEE';end if;
  direct:=true;
  q:=q||jsonb_build_object('shippingFee',fee,'finalTotal',(q->>'merchandiseTotal')::bigint+fee,
    'fingerprint',q->>'fingerprint'||'|ghn:'||fee::text||':'||md5(p_delivery::text));
 end if;
 direct:=coalesce(direct,false);
 return q||jsonb_build_object('directCheckout',direct,'contactForDelivery',not direct,
  'readyToPay',case when direct then not exists(select 1 from jsonb_array_elements(q->'availability') a where a->>'availability'='insufficient') else (q->>'readyToPay')::boolean end,
  'fingerprint',q->>'fingerprint'||'|direct-sandbox:'||direct::text);
end $$;


create or replace function public.reserve_commerce_order(p_id uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; ln record; qty integer; available integer;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id for update;
 if not (o.is_test and o.payment_mode='sepay_sandbox' and o.payment_method='sepay_sandbox'
  and o.shipping_method='delivery' and ((o.shipping_region='hcm' and o.shipping_fee=0) or (o.shipping_region='domestic' and o.shipping_fee is not null))) then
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

revoke all on function public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid) from public,anon,authenticated;
grant execute on function public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid) to service_role;
commit;
