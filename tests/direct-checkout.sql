begin;
create function pg_temp.check(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Failed: %',label;end if;end $$;
do $$
declare q jsonb; result jsonb; again jsonb; oid uuid; who uuid:='00000000-0000-4000-8000-000000000001'; request uuid:=gen_random_uuid();
 customer jsonb:='{"name":"Checkout test","phone":"0912345678","email":"test@example.invalid","address":"123 Test Street, Ho Chi Minh City"}';
 items jsonb:='[{"product_id":1,"quantity":1}]'; delivery jsonb:='{"method":"delivery","region":"hcm"}';
begin
 update products set active=true,purchase_enabled=true,price_status='confirmed' where id=1;
 update inventory set quantity=null where product_id=1;
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 perform pg_temp.check((q->>'directCheckout')::boolean and (q->>'readyToPay')::boolean,'HCMC can pay without manual stock confirmation');
 perform pg_temp.check(not (q->>'stockReady')::boolean,'unknown stock remains unknown');
 result:=create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 oid:=(result->>'orderId')::uuid;
 perform pg_temp.check((result->>'expiresAt')::timestamptz=now()+interval '30 minutes','deadline is exactly 30 minutes');
 perform pg_temp.check(result->>'orderState'='awaiting_payment','new order goes directly to payment');
 perform pg_temp.check((select quantity is null from inventory where product_id=1),'no invented stock');
 perform pg_temp.check((select count(*)=0 from stock_reservations where order_id=oid),'unknown stock is not reserved as real stock');
 again:=create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 perform pg_temp.check(again->>'orderId'=result->>'orderId','retries do not duplicate orders');
 perform pg_temp.check(again->>'expiresAt'=result->>'expiresAt','retry does not restart payment timer');
 perform pg_temp.check((select status='pending' from orders where id=oid),'creation never marks an order paid');
 update orders set order_state='awaiting_details' where id=oid;
 again:=create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 perform pg_temp.check(again->>'orderId'=oid::text and again->>'orderState'='awaiting_payment','existing request moves to payment without duplication');
 perform settle_sandbox_order(oid,(result->>'total')::bigint,'TEST-DIRECT-'||gen_random_uuid(),'paid','{}');
 perform pg_temp.check((select status='paid' and order_state='confirmed' from orders where id=oid),'verified payment confirms order');

 q:=quote_checkout_v3(items,'{"method":"delivery","region":"domestic"}','sepay_sandbox');
 perform pg_temp.check(not (q->>'directCheckout')::boolean and q->>'shippingFee' is null,'outside HCMC never invents delivery fees');
 begin
  perform create_order_v3(who,customer,items,'{"method":"delivery","region":"domestic"}','sepay_sandbox',q->>'fingerprint',gen_random_uuid());
  raise exception 'outside HCMC unexpectedly accepted';
 exception when others then if sqlerrm<>'CONTACT_FOR_DELIVERY' then raise;end if;end;

 update inventory set quantity=0 where product_id=1;
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 perform pg_temp.check(not (q->>'readyToPay')::boolean,'known sold-out stock stays blocked');
 begin
  perform create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',gen_random_uuid());
  raise exception 'sold out unexpectedly accepted';
 exception when others then if sqlerrm<>'STOCK_CHANGED' then raise;end if;end;

 update inventory set quantity=2 where product_id=1;
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 result:=create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',gen_random_uuid());
 perform pg_temp.check((select quantity=1 from stock_reservations where order_id=(result->>'orderId')::uuid),'known stock reservation preserved');
 update inventory set quantity=1 where product_id=1;
 select checkout_request_id into request from orders where id=(result->>'orderId')::uuid;
 again:=create_order_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 perform pg_temp.check(again->>'orderId'=result->>'orderId','retry keeps its own last-unit reservation');
 begin
  perform create_order_v3(who,customer,'[{"product_id":1,"quantity":2}]',delivery,'sepay_sandbox',q->>'fingerprint',request);
  raise exception 'changed request unexpectedly accepted';
 exception when others then if sqlerrm<>'REQUEST_CONFLICT' then raise;end if;end;

 result:=create_order_v3(who,customer,items,delivery,'sepay_sandbox','stale',gen_random_uuid());
 perform pg_temp.check(result->>'code'='PRICE_CHANGED','changed price requires review');
 update inventory set quantity=10 where product_id=1;
 delivery:=jsonb_build_object('method','delivery','region','domestic','carrier','ghtk','address',customer->>'address','carrierFee',38000);
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 perform pg_temp.check((q->>'directCheckout')::boolean,'domestic GHTK can use direct sandbox checkout');
 result:=create_order_with_carrier_v3(who,customer,items,delivery||'{"carrierFee":40000}', 'sepay_sandbox',q->>'fingerprint',gen_random_uuid());
 perform pg_temp.check(result->>'code'='PRICE_CHANGED','carrier price changes require new confirmation');
 request:=gen_random_uuid();
 result:=create_order_with_carrier_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 oid:=(result->>'orderId')::uuid;
 perform pg_temp.check((select shipping_carrier='GHTK BBS' and shipping_fee=38000 and total=(q->>'merchandiseTotal')::bigint+38000 and order_state='awaiting_payment' from orders where id=oid),'GHTK fee and carrier belong to the same checkout');
 again:=create_order_with_carrier_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',request);
 perform pg_temp.check(again->>'orderId'=oid::text,'carrier checkout retries keep the same order');
 perform settle_sandbox_order(oid,(result->>'total')::bigint,'TEST-CARRIER-'||gen_random_uuid(),'paid','{}');
 perform pg_temp.check((select status='paid' and shipping_fee=38000 from orders where id=oid),'combined payment settles the order without a second fee');
 delivery:=delivery||'{"region":"hcm","carrier":"ahamove","carrierFee":90000}';
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 result:=create_order_with_carrier_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',gen_random_uuid());
 oid:=(result->>'orderId')::uuid;
 perform pg_temp.check((select shipping_carrier='Ahamove' and shipping_fee=90000 and total=(q->>'merchandiseTotal')::bigint+90000 from orders where id=oid),'optional paid Ahamove in HCMC uses the full amount');
 perform pg_temp.check((select quantity=1 from stock_reservations where order_id=oid),'Ahamove keeps stock reservation');
 delivery:=delivery||'{"demo":true,"carrierFee":65000}';
 q:=quote_checkout_v3(items,delivery,'sepay_sandbox');
 result:=create_order_with_carrier_v3(who,customer,items,delivery,'sepay_sandbox',q->>'fingerprint',gen_random_uuid());
 oid:=(result->>'orderId')::uuid;
 perform pg_temp.check((select tracking_number is null from orders where id=oid),'unpaid demo order has no tracking code');
 perform settle_sandbox_order(oid,(result->>'total')::bigint,'TEST-DEMO-'||gen_random_uuid(),'paid','{}');
 perform pg_temp.check((select tracking_number='DEMO-AHA-'||payment_code and shipping_carrier='Ahamove · Demo' from orders where id=oid),'verified sandbox payment assigns demo tracking');
 perform pg_temp.check(not has_function_privilege('authenticated','public.create_order_with_carrier_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid)','execute'),'customer cannot bypass server rates');
 perform pg_temp.check(not has_function_privilege('anon','public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid)','execute'),'anonymous write denied');
 perform pg_temp.check(not has_function_privilege('authenticated','public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid)','execute'),'forged user IDs denied');
end $$;
rollback;

begin;
do $$
declare who uuid:='00000000-0000-4000-8000-000000000001'; q jsonb; r jsonb; oid uuid; evidence jsonb;
 cust jsonb:='{"name":"Local only","phone":"0912345678","email":"test@example.invalid","address":"123 Test Street, Ho Chi Minh City"}';
 items jsonb:='[{"product_id":1,"quantity":1}]'; delivery jsonb:='{"method":"delivery","region":"domestic"}';
begin
 update products set active=true,purchase_enabled=true,price_status='confirmed' where id=1;
 update inventory set quantity=3 where product_id=1;
 q:=quote_checkout_v3(items,delivery,'sepay_live');
 assert not (q->>'readyToPay')::boolean;
 begin
  perform create_order_v3_review_flow(who,cust,items,delivery,'sepay_live',q->>'fingerprint',gen_random_uuid());
  raise exception 'role gate failed';
 exception when others then if sqlerrm<>'ADMIN_REQUIRED' then raise;end if;end;
 insert into admin_users values(who);
 r:=create_order_v3_review_flow(who,cust,items,delivery,'sepay_live',q->>'fingerprint',gen_random_uuid());
 oid:=(r->>'orderId')::uuid;
 assert r->>'orderState'='awaiting_details' and r->>'isTest'='false';
 perform admin_commerce_action(who,'prepare-order',jsonb_build_object('id',oid,'revision',r->'revision','shipping_fee',45000,'shipping_carrier','Manual review'));
 r:=commerce_order_result(oid);
 q:=customer_order_action(who,oid,'review',r);
 r:=customer_order_action(who,oid,'accept',r||jsonb_build_object('fingerprint',q->'quote'->>'fingerprint'));
 assert r->>'orderState'='awaiting_payment';
 assert (r->>'total')::bigint=(r->>'before')::bigint-(r->>'savings')::bigint+45000;
 assert (r->>'shippingFee')::bigint=45000;
 evidence:=jsonb_build_object('provider','sepay_live','invoice',r->>'code','amount',r->'total','status','CAPTURED','order_id','local');
 begin
  perform settle_live_order(oid,1,'sepay-live:local:CAPTURED','paid',evidence);
  raise exception 'mismatch accepted';
 exception when others then if sqlerrm<>'PAYMENT_MISMATCH' then raise;end if;end;
 for n in 1..2 loop perform settle_live_order(oid,(r->>'total')::bigint,'sepay-live:local:CAPTURED','paid',evidence);end loop;
 assert (select count(*) from payment_events where order_id=oid)=1;
 assert exists(select 1 from order_receipts where order_id=oid and (document->>'shipping')::bigint=45000 and (document->>'total')::bigint=(r->>'total')::bigint and number like 'RC-%' and document->>'isTest'='false' and email_requested_at is null);
 assert exists(select 1 from stock_reservations where order_id=oid and expires_at is null and state='held');
 assert not has_function_privilege('authenticated','public.settle_live_order(uuid,bigint,text,text,jsonb)','execute');
end $$;
rollback;
begin;
create or replace function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.refund_user',true),'')::uuid$$;
do $$
declare who uuid:='00000000-0000-4000-8000-000000000001'; r jsonb; oid uuid; request uuid; evidence jsonb; i bigint; q jsonb; items jsonb; rid uuid;
 customer jsonb:='{"name":"Checkout test","phone":"0912345678","email":"test@example.invalid","address":"123 Test Street, Ho Chi Minh City"}';
 delivery jsonb:='{"method":"delivery","region":"domestic","carrier":"ghtk","carrierFee":45000,"demo":true,"address":"123 Test Street, Test Ward"}';
begin
 assert not has_function_privilege('authenticated','public.exam_checkout(uuid,jsonb,jsonb,jsonb,text,uuid)','execute');
 insert into admin_users values(who);
 begin
  perform exam_checkout(who,customer,'[{"product_id":1,"quantity":1}]',delivery,null,null);
  raise exception 'invalid product accepted';
 exception when others then if sqlerrm<>'INVALID_PRODUCT' then raise;end if;end;
 update store_promotions set config=jsonb_set(config,'{productIds}','[]');
 foreach i in array array[100092,100061,100051] loop
  insert into products(id,slug,name,category,mood,material,price,image) values(i,'local'||i,'local','local','local','local',1000,'test') on conflict(id) do update set price=1000;
  request:=gen_random_uuid();
  items:=jsonb_build_array(jsonb_build_object('product_id',i,'quantity',1));
  q:=exam_checkout(who,customer,items,delivery,null,null);
  r:=exam_checkout(who,customer,items,delivery,q->>'fingerprint',request);
  oid:=(r->>'orderId')::uuid;
  assert r->>'total'='46000' and r->>'shippingFee'='45000' and r->>'isTest'='false' and r->>'status'='pending';
  assert exam_checkout(who,customer,items,delivery,q->>'fingerprint',request)->>'orderId'=r->>'orderId';
  assert not exists(select 1 from order_receipts where order_id=oid);
  evidence:=jsonb_build_object('provider','sepay_live','invoice',r->>'code','amount',46000,'status','CAPTURED','order_id','local'||i);
  perform settle_live_order(oid,46000,'sepay-live:local'||i||':CAPTURED','paid',evidence);
  assert exists(select 1 from orders where id=oid and fulfillment_status='unconfirmed' and tracking_number is null);
  assert exists(select 1 from order_receipts where order_id=oid and document->'items'->0->>'productId'=i::text and document->>'total'='46000');
  assert not has_table_privilege('authenticated','refund_destinations','select');
  begin
   perform customer_order_action(who,oid,'cancel',commerce_order_result(oid)||'{"reason":"refund exam","refundAccount":{"number":"abc"}}'::jsonb);
   raise exception 'invalid destination accepted';
  exception when others then if sqlerrm<>'INVALID_REFUND_ACCOUNT' then raise;end if;end;
  r:=customer_order_action(who,oid,'cancel',commerce_order_result(oid)||'{"reason":"refund exam","refundAccount":{"bank":"MB","number":"000123456","holder":"Test User","confirmed":true}}'::jsonb);
  assert exists(select 1 from refund_destinations where order_id=oid and account_no='000123456');
  assert not exists(select 1 from order_history where order_id=oid and detail::text like '%000123456%');
  perform set_config('app.refund_user','',true);
  begin
   perform read_refund_destination(oid);
   raise exception 'non-admin read';
  exception when others then if sqlerrm<>'ADMIN_REQUIRED' then raise;end if;end;
  perform set_config('app.refund_user',who::text,true);
  assert read_refund_destination(oid) is null;
  assert exists(select 1 from admin_pending_tasks() t where t.order_id=oid and t.kind='cancel_paid');
  select id into rid from order_requests where order_id=oid and status='pending';
  perform admin_commerce_action(who,'resolve-request',jsonb_build_object('id',oid,'revision',r->'revision','request_id',rid,'decision','approved'));
  assert exists(select 1 from orders where id=oid and refund_status='pending');
  assert read_refund_destination(oid)->>'number'='000123456';
  assert exists(select 1 from admin_pending_tasks() t where t.order_id=oid and t.kind='repay');
  if i<>100092 then
   begin
    perform admin_commerce_action(who,'confirm-refund',jsonb_build_object('id',oid,'revision',commerce_order_result(oid)->'revision','refund_confirmed',true,'reference','BANK-TEST-100092'));
    raise exception 'duplicate refund accepted';
   exception when others then if sqlerrm<>'DUPLICATE_REFUND_REFERENCE' then raise;end if;end;
   assert read_refund_destination(oid)->>'number'='000123456';
  end if;
  perform admin_commerce_action(who,'confirm-refund',jsonb_build_object('id',oid,'revision',commerce_order_result(oid)->'revision','refund_confirmed',true,'reference','bank-test-'||i));
  assert not exists(select 1 from refund_destinations where order_id=oid);
  assert not exists(select 1 from admin_pending_tasks() t where t.order_id=oid);
  assert exists(select 1 from orders where id=oid and refund_status='refunded');
 end loop;
 items:='[{"product_id":100092,"quantity":2},{"product_id":100061,"quantity":1},{"product_id":100051,"quantity":1}]';
 q:=exam_checkout(who,customer,items,delivery,null,null);
 assert q->>'merchandiseTotal'='4000' and q->>'finalTotal'='49000';
 r:=exam_checkout(who,customer||'{"checkout_source":"cart"}',items,delivery,q->>'fingerprint',gen_random_uuid());
 assert (select checkout_source='cart' and total=49000 from orders where id=(r->>'orderId')::uuid);
 assert (select sum(quantity*unit_price)=4000 from order_items where order_id=(r->>'orderId')::uuid);
end $$;
rollback;
