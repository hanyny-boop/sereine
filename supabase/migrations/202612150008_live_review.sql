begin;
-- Live payments always require store review. Never reuse a test quote or a test order.
alter function public.quote_checkout_v3(jsonb,jsonb,text,uuid) rename to quote_test_checkout_v3;
create function public.quote_checkout_v3(p_items jsonb,p_delivery jsonb,p_method text default 'sepay_sandbox',p_order uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb;
begin
 if p_method is distinct from 'sepay_live' then return quote_test_checkout_v3(p_items,p_delivery,p_method,p_order);end if;
 if p_delivery->>'method' is distinct from 'delivery' or coalesce(p_delivery->>'region','') not in ('hcm','domestic')
    or (p_delivery - 'method' - 'region') <> '{}'::jsonb then raise exception 'INVALID_DELIVERY';end if;
 if p_order is not null and not exists(select 1 from orders where id=p_order and payment_mode='sepay_live' and not is_test) then raise exception 'ORDER_LOCKED';end if;
 q:=quote_checkout_v3_review_flow(p_items,p_delivery,'sepay_sandbox',p_order);
 return q||jsonb_build_object('fingerprint',q->>'fingerprint'||'|live-review','directCheckout',false,
  'readyToPay',p_order is not null and coalesce((q->>'readyToPay')::boolean,false));
end $$;
revoke all on function public.quote_checkout_v3(jsonb,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.quote_checkout_v3(jsonb,jsonb,text,uuid) to service_role;
create or replace function public.create_order_v3_review_flow(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; o orders%rowtype; item jsonb; digest text; expiry timestamptz; ready boolean; c jsonb;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 if p_method='sepay_live' and not exists(select 1 from admin_users where user_id=p_user_id) then raise exception 'ADMIN_REQUIRED';end if;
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

 insert into orders(checkout_source,user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,promotion_savings,promotion_id,checkout_request_id,payment_mode,is_test,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,delivery_estimate,payment_method,expires_at,request_fingerprint)
 values(coalesce(p_customer->>'checkout_source','cart'),p_user_id,trim(p_customer->>'name'),trim(p_customer->>'phone'),trim(p_customer->>'email'),trim(p_customer->>'address'),left(coalesce(p_customer->>'note',''),1000),
 coalesce((q->>'finalTotal')::bigint,(q->>'total')::bigint),'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),(q->>'before')::bigint,(q->>'savings')::bigint,c->>'id',p_request_id,case when p_method='sepay_live' then p_method else 'sepay_sandbox' end,p_method<>'sepay_live',3,
 case when not ready then 'awaiting_details' when p_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,p_delivery->>'method',p_delivery->>'region',(q->>'shippingFee')::bigint,q->>'deliveryEstimate',p_method,
 case when ready and p_method='cod_sandbox' then null else expiry end,digest) returning * into o;
 for item in select * from jsonb_array_elements(q->'lines') loop
  insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price,promotion_savings,promotion_id) values(o.id,(item->>'productId')::bigint,(item->>'quantity')::integer,(item->>'price')::bigint,(item->>'base')::bigint,(item->>'saving')::bigint,item->>'promotionId');
 end loop;
 if ready then perform reserve_commerce_order(o.id);end if;
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user_id,'order_created',jsonb_build_object('state',o.order_state,'shippingFee',o.shipping_fee,'isTest',o.is_test));
 return commerce_order_result(o.id);
end $$;
create function public.settle_live_order(p_id uuid,p_total bigint,p_event text,p_state text,p_payload jsonb) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id for update;
 if not found or o.payment_mode<>'sepay_live' or o.is_test or o.payment_method<>'sepay_live' or o.total is distinct from p_total or p_total<=0
 or p_payload->>'provider' is distinct from 'sepay_live' or p_payload->>'invoice' is distinct from o.payment_code
 or (p_payload->>'amount')::numeric is distinct from p_total or nullif(p_payload->>'order_id','') is null
 or p_event is distinct from ('sepay-live:'||(p_payload->>'order_id')||':'||(p_payload->>'status'))
 or (p_state='paid' and p_payload->>'status' is distinct from 'CAPTURED')
 or (p_state='cancelled' and coalesce(p_payload->>'status','') not in ('CANCELLED','CANCELED')) then raise exception 'PAYMENT_MISMATCH';end if;
 if p_state is null or p_state not in('paid','cancelled') then raise exception 'INVALID_PAYMENT_STATE';end if;
 insert into payment_events(id,order_id,payload) values(p_event,p_id,p_payload) on conflict do nothing;
 if not found and not exists(select 1 from payment_events where id=p_event and order_id=p_id) then raise exception 'EVENT_CONFLICT';end if;
 if o.status='pending' or (p_state='paid' and o.status in('expired','cancelled','failed')) then update orders set status=p_state,paid_at=case when p_state='paid' then now() else paid_at end where id=p_id;end if;
 if p_state='paid' and o.status='pending' and (select order_state from orders where id=o.id)='confirmed' then
  update stock_reservations set expires_at=null where order_id=o.id and state='held';
 end if;
 return (select status from orders where id=p_id);
end $$;

revoke all on function public.settle_live_order(uuid,bigint,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.settle_live_order(uuid,bigint,text,text,jsonb) to service_role;
create function public.live_order_stock() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.payment_mode='sepay_live' and new.fulfillment_status='delivered' and old.fulfillment_status<>'delivered' then
  if new.status<>'paid' or new.order_state<>'confirmed' then raise exception 'PAYMENT_REQUIRED';end if;
  update inventory i set quantity=i.quantity-r.quantity,revision=i.revision+1,updated_at=now()
   from stock_reservations r where r.order_id=new.id and r.state='held' and i.product_id=r.product_id;
  update stock_reservations set state='consumed' where order_id=new.id and state='held';
 end if;
 return new;
end $$;
create trigger live_order_stock after update of fulfillment_status on public.orders for each row execute function public.live_order_stock();
create or replace function public.ensure_verified_receipt(p_order_id uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; e payment_events%rowtype; lines jsonb; receipt_id uuid; evidence jsonb;
begin
 select * into o from orders where id=p_order_id for update;
 if not found or o.status<>'paid' or o.payment_mode not in ('sepay_sandbox','sepay_live') then return null;end if;
 select * into e from payment_events where order_id=o.id
  and payload->>'provider'=o.payment_mode and payload->>'status'='CAPTURED'
  and payload->>'invoice'=o.payment_code and (payload->>'amount')::numeric=o.total
  order by created_at limit 1;
 if not found then return null;end if;
 evidence:=jsonb_build_object('provider',case when o.is_test then 'SePay Sandbox' else 'SePay' end,'orderId',e.payload->>'order_id',
  'transactionId',e.payload->>'transaction_id','eventId',e.id,'status','CAPTURED',
  'amount',o.total,'verifiedAt',coalesce(o.paid_at,e.created_at));
 if o.order_state not in('payment_review','cancelled','expired') then
  select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'productId',i.product_id,'quantity',i.quantity,'price',i.unit_price) order by i.product_id),'[]') into lines
   from order_items i left join products p on p.id=i.product_id where i.order_id=o.id;
  insert into order_receipts(order_id,user_id,number,document,recipient,email_status)
  values(o.id,o.user_id,case when o.is_test then 'TEST-' else 'RC-' end||o.payment_code,jsonb_build_object('orderId',o.id,'code',o.payment_code,'name',o.customer_name,
   'items',lines,'before',o.subtotal_before_discounts,'savings',o.promotion_savings,'shipping',o.shipping_fee,'total',o.total,
   'currency','VND','issuedAt',coalesce(o.paid_at,e.created_at),'isTest',o.is_test,'payment',evidence),coalesce(o.customer_email,''),
   case when coalesce(o.customer_email,'')='' then 'no_email' else 'pending' end) on conflict(order_id) do nothing;
 end if;
 -- Add provenance to old documents, preserving the original commercial snapshot.
 update order_receipts set document=document||jsonb_build_object('payment',evidence)
  where order_id=o.id and not(document ? 'payment');
 return (select id from order_receipts where order_id=o.id);
end $$;
notify pgrst,'reload schema';
commit;
