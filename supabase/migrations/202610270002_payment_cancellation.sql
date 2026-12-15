begin;

-- Unpaid orders can be cancelled immediately; paid orders require a reviewed request.
-- Existing deadlines are preserved. Retrying checkout must never restart the timer.
alter table public.orders add column if not exists cancellation_reason text;

create or replace function public.commerce_order_result(p_id uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('orderId',id,'token',payment_token,'code',payment_code,'total',total,'before',subtotal_before_discounts,'savings',promotion_savings,
 'shippingFee',shipping_fee,'orderState',order_state,'status',status,'paymentMode',payment_mode,'paymentMethod',payment_method,'expiresAt',expires_at,'revision',revision,'isTest',is_test,
 'cancellationRequested',cancellation_requested,'cancellationReason',cancellation_reason,'refundStatus',refund_status,
 'fulfillmentStatus',fulfillment_status,'customerCancellationLocked',customer_cancellation_locked,'commerceVersion',commerce_version,'serverTime',now()) from orders where id=p_id
$$;

create or replace function public.expire_commerce_orders() returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(20261022,1);
 with changed as(update orders set
   status=case when order_state='awaiting_payment' then 'cancelled' else 'expired' end,
   cancellation_reason=case when order_state='awaiting_payment' then 'payment_timeout' else cancellation_reason end,
   order_state=case when order_state='awaiting_payment' then 'cancelled' else 'expired' end,
   cancellation_requested=false,revision=revision+1
  where commerce_version=3 and status='pending' and expires_at<=now() and order_state in('awaiting_payment','awaiting_details','ready_for_review') returning id,cancellation_reason)
 insert into order_history(order_id,event,detail) select id,case when cancellation_reason='payment_timeout' then 'payment_timeout' else 'expired' end,
  jsonb_build_object('reason',case when cancellation_reason='payment_timeout' then 'Payment was not completed before the deadline' else 'Confirmation window ended' end) from changed;
 get diagnostics n=row_count;
 update stock_reservations r set state='released' from orders o where r.order_id=o.id and r.state='held' and o.order_state in('expired','cancelled');
 update order_requests r set status='declined' from orders o where r.order_id=o.id and r.status='pending' and o.order_state in('expired','cancelled');
 return n;
end $$;

create or replace function public.create_order_v3_review_flow(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; o orders%rowtype; item jsonb; digest text; expiry timestamptz; ready boolean; c jsonb;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 digest:=md5(jsonb_build_object('customer',p_customer,'items',p_items,'delivery',p_delivery,'method',p_method)::text);
 select * into o from orders where checkout_request_id=p_request_id;
 if found then
  if o.user_id<>p_user_id or o.request_fingerprint<>digest then raise exception 'REQUEST_CONFLICT';end if;
  return commerce_order_result(o.id);
 end if;
 if (select count(*) from orders where user_id=p_user_id and commerce_version=3 and status='pending' and created_at>now()-interval '1 day')>=10 then raise exception 'TOO_MANY_OPEN_ORDERS';end if;
 q:=quote_checkout_v3(p_items,p_delivery,p_method);
 if q->>'fingerprint' is distinct from p_expected then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
 if exists(select 1 from jsonb_array_elements(q->'availability') a where a->>'availability'='insufficient') then raise exception 'STOCK_CHANGED';end if;
 ready:=(q->>'readyToPay')::boolean;
 expiry:=case when ready then now()+interval '30 minutes' else now()+interval '7 days' end;
 select config into c from store_promotions where id;

 insert into orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,promotion_savings,promotion_id,checkout_request_id,payment_mode,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,delivery_estimate,payment_method,expires_at,request_fingerprint)
 values(p_user_id,trim(p_customer->>'name'),trim(p_customer->>'phone'),trim(p_customer->>'email'),trim(p_customer->>'address'),left(coalesce(p_customer->>'note',''),1000),
 coalesce((q->>'finalTotal')::bigint,(q->>'total')::bigint),'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),(q->>'before')::bigint,(q->>'savings')::bigint,c->>'id',p_request_id,'sepay_sandbox',3,
 case when not ready then 'awaiting_details' when p_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,p_delivery->>'method',p_delivery->>'region',(q->>'shippingFee')::bigint,q->>'deliveryEstimate',p_method,
 case when ready and p_method='cod_sandbox' then null else expiry end,digest) returning * into o;
 for item in select * from jsonb_array_elements(q->'lines') loop
  insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price,promotion_savings,promotion_id) values(o.id,(item->>'productId')::bigint,(item->>'quantity')::integer,(item->>'price')::bigint,(item->>'base')::bigint,(item->>'saving')::bigint,item->>'promotionId');
 end loop;
 if ready then perform reserve_commerce_order(o.id);end if;
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user_id,'order_created',jsonb_build_object('state',o.order_state,'shippingFee',o.shipping_fee,'isTest',true));
 return commerce_order_result(o.id);
end $$;

create or replace function public.create_order_v3(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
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

create or replace function public.customer_order_action(p_actor uuid,p_id uuid,p_action text,p_record jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; q jsonb; items jsonb; ln jsonb; c jsonb; expiry timestamptz;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 select * into o from orders where id=p_id and user_id=p_actor for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 if p_action='read' then return commerce_order_result(o.id);end if;
 if o.commerce_version<>3 then raise exception 'LEGACY_ORDER_CONTACT_STORE';end if;
 if p_action='cancel' and o.order_state='cancelled' then return commerce_order_result(o.id);end if;
 if p_action='cancel' and o.cancellation_requested and o.order_state='confirmed' and o.status='paid' then return commerce_order_result(o.id);end if;
 if p_action='cancel' and o.status<>'paid' and (o.customer_cancellation_locked or o.fulfillment_status in('processing','shipped','delivered')) then raise exception 'ORDER_ALREADY_CONFIRMED';end if;
 if p_action='accept' and o.order_state in('awaiting_payment','confirmed') then return commerce_order_result(o.id);end if;
 if (p_record->>'revision')::integer is distinct from o.revision then raise exception 'ORDER_CHANGED';end if;
 if o.order_state in('cancelled','expired','payment_review') or o.fulfillment_status in('shipped','delivered') then raise exception 'ORDER_LOCKED';end if;
 if p_action in('review','accept') then
  if o.order_state<>'ready_for_review' then raise exception 'ORDER_NOT_READY';end if;
  select jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity) order by product_id) into items from order_items where order_id=p_id;
  q:=quote_checkout_v3(items,jsonb_build_object('method',o.shipping_method,'region',o.shipping_region),o.payment_method,o.id);
  if p_action='review' then return jsonb_build_object('quote',q,'revision',o.revision);end if;
  if q->>'fingerprint' is distinct from p_record->>'fingerprint' then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
  if not (q->>'readyToPay')::boolean then raise exception 'STOCK_CHANGED';end if;
  select config into c from store_promotions where id;expiry:=now()+interval '30 minutes';

  for ln in select * from jsonb_array_elements(q->'lines') loop
   update order_items set unit_price=(ln->>'price')::bigint,original_unit_price=(ln->>'base')::bigint,promotion_savings=(ln->>'saving')::bigint,promotion_id=ln->>'promotionId' where order_id=p_id and product_id=(ln->>'productId')::bigint;
  end loop;
  update orders set total=(q->>'finalTotal')::bigint,subtotal_before_discounts=(q->>'before')::bigint,promotion_savings=(q->>'savings')::bigint,
   order_state=case when payment_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,expires_at=case when payment_method='cod_sandbox' then null else expiry end,revision=revision+1 where id=p_id;
  perform reserve_commerce_order(p_id);
 elsif p_action='cancel' then
  if length(trim(coalesce(p_record->>'reason',''))) not between 3 and 500 then raise exception 'REASON_REQUIRED';end if;
  if o.status='paid' then
   if o.order_state<>'confirmed' or o.fulfillment_status not in('unconfirmed','processing','on_hold') then raise exception 'ORDER_LOCKED';end if;
   insert into order_requests(order_id,kind,value) values(p_id,'cancel',trim(p_record->>'reason')) on conflict do nothing;
   update orders set cancellation_requested=true,revision=revision+1 where id=p_id;
   insert into order_history(order_id,actor_id,event,detail) values(p_id,p_actor,'customer_cancel',jsonb_build_object('reason',trim(p_record->>'reason')));
  else
   if o.status<>'pending' or o.fulfillment_status not in('unconfirmed','on_hold')
     or o.order_state not in('awaiting_details','ready_for_review','awaiting_payment','confirmed') then raise exception 'ORDER_LOCKED';end if;
   update orders set order_state='cancelled',status='cancelled',cancellation_reason='customer',
    cancellation_requested=false,expires_at=null,revision=revision+1 where id=p_id;
   update stock_reservations set state='released' where order_id=p_id and state='held';
   update order_requests set status='declined' where order_id=p_id and status='pending';
   insert into order_history(order_id,actor_id,event,detail) values(p_id,p_actor,'customer_cancelled',jsonb_build_object('reason',trim(p_record->>'reason')));
  end if;
  return commerce_order_result(p_id);
 elsif p_action='address' then
  if length(trim(coalesce(p_record->>'address',''))) not between 12 and 300 then raise exception 'ADDRESS_REQUIRED';end if;
  insert into order_requests(order_id,kind,value) values(p_id,'address',trim(p_record->>'address')) on conflict do nothing;
  update orders set revision=revision+1 where id=p_id;
 else raise exception 'INVALID_ACTION';end if;
 insert into order_history(order_id,actor_id,event,detail) values(p_id,p_actor,'customer_'||p_action,p_record-'fingerprint');
 return commerce_order_result(p_id);
end $$;

create or replace function public.admin_commerce_action(p_actor uuid,p_action text,p_record jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; inv inventory%rowtype; held integer; qty integer; r order_requests%rowtype; c jsonb; v integer; q jsonb; items jsonb;
begin
 if not exists(select 1 from admin_users where user_id=p_actor) then raise exception 'ADMIN_REQUIRED';end if;
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 if p_action='inventory' then
  insert into inventory(product_id) values((p_record->>'id')::bigint) on conflict do nothing;
  select * into inv from inventory where product_id=(p_record->>'id')::bigint for update;
  if inv.revision is distinct from (p_record->>'revision')::integer then raise exception 'INVENTORY_CHANGED';end if;
  qty:=(p_record->>'quantity')::integer;
  select coalesce(sum(quantity),0) into held from stock_reservations where product_id=inv.product_id and state='held' and (expires_at is null or expires_at>now());
  if (qty is null and held>0) or qty<held then raise exception 'BELOW_RESERVED_STOCK';end if;
  update inventory set quantity=qty,revision=revision+1,updated_at=now() where product_id=inv.product_id;
 elsif p_action='promotion' then
  c:=p_record->'config';
  if c is null or not(c ?& array['id','title','enabled','percent','startsAt','endsAt','productIds']) or (c->>'percent')::integer<>10 or jsonb_typeof(c->'productIds')<>'array' or (c->>'startsAt')::timestamptz>=(c->>'endsAt')::timestamptz or length(c->>'id') not between 1 and 100 then raise exception 'INVALID_PROMOTION';end if;
  if exists(select 1 from jsonb_array_elements_text(c->'productIds') x where not exists(select 1 from products where id=x::bigint)) then raise exception 'INVALID_PRODUCT';end if;
  update store_promotions set config=c,revision=revision+1 where id and revision=(p_record->>'revision')::integer;
  if not found then raise exception 'CONFIG_CHANGED';end if;
 elsif p_action='settings' then
  if jsonb_typeof(coalesce(p_record->'testimonials','[]'))<>'array' or jsonb_array_length(coalesce(p_record->'testimonials','[]'))>20 then raise exception 'INVALID_CONTENT';end if;
  if exists(select 1 from jsonb_array_elements(coalesce(p_record->'testimonials','[]')) t where coalesce(length(t->>'name'),0) not between 1 and 100 or coalesce(length(t->>'quote'),0) not between 1 and 1200 or coalesce((t->>'verified')::boolean,false)=false) then raise exception 'VERIFIED_REVIEWS_ONLY';end if;
  if jsonb_typeof(coalesce(p_record->'team_members','[]'))<>'array' or jsonb_array_length(coalesce(p_record->'team_members','[]'))>20 then raise exception 'INVALID_CONTENT';end if;
  if exists(select 1 from jsonb_array_elements(coalesce(p_record->'team_members','[]')) t where coalesce(length(trim(t->>'name')),0) not between 1 and 100 or coalesce(length(t->>'role'),0) not between 1 and 120 or coalesce(length(t->>'bio'),0) not between 1 and 700 or (coalesce(t->>'photo','')<>'' and (t->>'photo' !~ '^https://[^[:space:]]+$' or length(t->>'photo')>2000))) then raise exception 'INVALID_CONTENT';end if;
  if coalesce((p_record->>'pickup_enabled')::boolean,false) and length(trim(p_record->>'pickup_address'))<12 then raise exception 'PICKUP_ADDRESS_REQUIRED';end if;
  update commerce_settings set pickup_enabled=(p_record->>'pickup_enabled')::boolean,pickup_address=left(trim(p_record->>'pickup_address'),300),
   cod_sandbox_enabled=(p_record->>'cod_sandbox_enabled')::boolean,delivery_estimate=left(p_record->>'delivery_estimate',300),contact_email=left(p_record->>'contact_email',254),contact_phone=left(p_record->>'contact_phone',50),about_intro=left(coalesce(p_record->>'about_intro',''),3000),testimonials=coalesce(p_record->'testimonials','[]'),team_members=coalesce(p_record->'team_members','[]'),revision=revision+1
   where id and revision=(p_record->>'revision')::integer;
  if not found then raise exception 'CONFIG_CHANGED';end if;
 else
  select * into o from orders where id=(p_record->>'id')::uuid for update;
  if not found then raise exception 'ORDER_NOT_FOUND';end if;
  if o.revision is distinct from (p_record->>'revision')::integer then raise exception 'ORDER_CHANGED';end if;
  if o.order_state in('cancelled','expired') and p_action<>'confirm-refund' then raise exception 'ORDER_LOCKED';end if;
  if p_action='prepare-order' then
   if o.commerce_version<>3 or o.order_state not in('awaiting_details','ready_for_review') then raise exception 'ORDER_LOCKED';end if;
   select jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity)) into items from order_items where order_id=o.id;
   q:=quote_checkout_v3(items,jsonb_build_object('method',o.shipping_method,'region',o.shipping_region),o.payment_method,o.id);
   if not (q->>'stockReady')::boolean then raise exception 'STOCK_CHANGED';end if;
   if p_record->>'shipping_fee' is null then raise exception 'SHIPPING_FEE_REQUIRED';end if;
   if o.shipping_region='hcm' and (p_record->>'shipping_fee')::bigint<>0 then raise exception 'HCM_DELIVERY_IS_FREE';end if;
   if o.shipping_region<>'hcm' and o.shipping_method='delivery' and length(trim(coalesce(p_record->>'shipping_carrier','')))<2 then raise exception 'CARRIER_REQUIRED';end if;
   update orders set shipping_fee=(p_record->>'shipping_fee')::bigint,shipping_carrier=left(p_record->>'shipping_carrier',100),delivery_estimate=left(coalesce(p_record->>'delivery_estimate',''),300),
    total=subtotal_before_discounts-promotion_savings+(p_record->>'shipping_fee')::bigint,order_state='ready_for_review',revision=revision+1 where id=o.id;
  elsif p_action='resolve-request' then
   select * into r from order_requests where id=(p_record->>'request_id')::uuid and order_id=o.id and status='pending' for update;
   if not found then raise exception 'REQUEST_NOT_FOUND';end if;
   if coalesce(p_record->>'decision','') not in('approved','declined') then raise exception 'INVALID_ACTION';end if;
   if p_record->>'decision'='approved' then
    if o.order_state='payment_review' or o.fulfillment_status in('shipped','delivered') then raise exception 'ORDER_LOCKED';end if;
    if r.kind='address' then
     if coalesce((p_record->>'same_delivery_fee_confirmed')::boolean,false)=false then raise exception 'CONFIRM_DELIVERY_FEE_UNCHANGED';end if;
     update orders set delivery_address=r.value where id=o.id;
    else
     update orders set order_state='cancelled',status=case when status='paid' then status else 'cancelled' end,refund_status=case when status='paid' and not is_test then 'pending' else 'not_required' end,cancellation_requested=false,cancellation_reason='store_approved',expires_at=null where id=o.id;
     update stock_reservations set state='released' where order_id=o.id and state='held';
     update order_requests set status='declined' where order_id=o.id and status='pending' and id<>r.id;
    end if;
   end if;
   update order_requests set status=p_record->>'decision' where id=r.id;
   update orders set revision=revision+1,cancellation_requested=case when r.kind='cancel' then false else cancellation_requested end where id=o.id;
  elsif p_action='confirm-refund' then
   if o.order_state<>'cancelled' or o.status<>'paid' or o.is_test or o.refund_status<>'pending' then raise exception 'REFUND_NOT_PENDING';end if;
   if coalesce((p_record->>'refund_confirmed')::boolean,false)=false or length(trim(coalesce(p_record->>'reference',''))) not between 3 and 120 then raise exception 'REFUND_CONFIRMATION_REQUIRED';end if;
   update orders set refund_status='refunded',revision=revision+1 where id=o.id;
  elsif p_action='delivery' then
   if o.cancellation_requested then raise exception 'CANCELLATION_PENDING';end if;
   if p_record->>'fulfillment_status' not in('unconfirmed','processing','shipped','delivered','on_hold') then raise exception 'INVALID_ACTION';end if;
   if p_record->>'fulfillment_status' in('processing','shipped','delivered') and o.status<>'paid' and not(o.payment_method='cod_sandbox' and o.order_state='confirmed') then raise exception 'PAYMENT_REQUIRED';end if;
   if o.fulfillment_status='delivered' and p_record->>'fulfillment_status'<>'delivered' then raise exception 'ORDER_LOCKED';end if;
   if p_record->>'fulfillment_status'='shipped' and o.fulfillment_status not in('processing','shipped','on_hold') then raise exception 'CONFIRM_BEFORE_SHIPPING';end if;
   if p_record->>'fulfillment_status'='delivered' and o.fulfillment_status not in('shipped','delivered') then raise exception 'SHIP_BEFORE_DELIVERY';end if;
   update orders set fulfillment_status=p_record->>'fulfillment_status',shipping_carrier=left(p_record->>'shipping_carrier',100),tracking_number=left(p_record->>'tracking_number',100),revision=revision+1 where id=o.id;
   if p_record->>'fulfillment_status'='delivered' and o.is_test then update stock_reservations set state='released' where order_id=o.id and state='held';end if;
  elsif p_action='cod-collected' then
   if not(o.is_test and o.payment_method='cod_sandbox' and o.fulfillment_status='delivered' and o.order_state='confirmed') then raise exception 'COD_NOT_READY';end if;
   update orders set status='paid',paid_at=now(),revision=revision+1 where id=o.id;
  else raise exception 'INVALID_ACTION';end if;
  insert into order_history(order_id,actor_id,event,detail) values(o.id,p_actor,'admin_'||p_action,p_record);
 end if;
 insert into admin_activity(actor_id,action,target) values(p_actor,'commerce_'||p_action,coalesce(p_record->>'id','settings'));
 return jsonb_build_object('saved',true);
end $$;

notify pgrst,'reload schema';
commit;
