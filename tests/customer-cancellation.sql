begin;
create function pg_temp.assert_true(ok boolean,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FAIL: %',msg;end if;end $$;
create function pg_temp.sample_order(who uuid,payment text default 'pending',state text default 'awaiting_payment',delivery text default 'unconfirmed',test_mode boolean default true) returns uuid language plpgsql as $$
declare oid uuid;
begin
 insert into public.orders(user_id,customer_name,customer_phone,customer_email,delivery_address,total,payment_code,status,order_state,fulfillment_status,commerce_version,is_test,payment_mode,payment_method,expires_at)
 values(who,'Cancellation test','0000000000','cancellation@example.invalid','Rollback-only test address',100000,'CANCEL-TEST-'||gen_random_uuid(),payment,state,delivery,3,test_mode,'sepay_sandbox','sepay_sandbox',case when payment='pending' then now()+interval '30 minutes' else null end) returning id into oid;
 return oid;
end $$;
create function pg_temp.expect_order_error(who uuid,oid uuid,action text,record jsonb,wanted text) returns void language plpgsql as $$
begin
 begin perform public.customer_order_action(who,oid,action,record);
 exception when others then if sqlerrm=wanted then return;end if;raise exception 'Expected %, got %',wanted,sqlerrm;end;
 raise exception 'Expected error % but action succeeded',wanted;
end $$;
create function pg_temp.expect_admin_error(who uuid,action text,record jsonb,wanted text) returns void language plpgsql as $$
begin
 begin perform public.admin_commerce_action(who,action,record);
 exception when others then if sqlerrm=wanted then return;end if;raise exception 'Expected %, got %',wanted,sqlerrm;end;
 raise exception 'Expected admin error % but action succeeded',wanted;
end $$;
do $$
declare who uuid; oid uuid; item bigint; original_quantity integer; result jsonb; delivery text; rid uuid; expiry_count integer;
begin
 select user_id into who from public.admin_users limit 1;
 select product_id,quantity into item,original_quantity from public.inventory limit 1;
 if who is null or item is null then raise exception 'Test fixture missing';end if;
 oid:=pg_temp.sample_order(who);
 insert into public.stock_reservations(order_id,product_id,quantity,state,expires_at) values(oid,item,1,'held',now()+interval '30 minutes');
 perform pg_temp.expect_order_error(gen_random_uuid(),oid,'cancel','{"revision":0,"reason":"Changed my mind"}','ORDER_NOT_FOUND');
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":99,"reason":"Changed my mind"}','ORDER_CHANGED');
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":0,"reason":"  "}','REASON_REQUIRED');
 result:=public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}');
 perform pg_temp.assert_true(result->>'orderState'='cancelled','unpaid order cancels immediately');
 perform pg_temp.assert_true((select status='cancelled' and revision=1 and expires_at is null and cancellation_reason='customer' from orders where id=oid),'cancellation fields');
 perform pg_temp.assert_true((select state='released' from stock_reservations where order_id=oid),'reservation released');
 perform pg_temp.assert_true((select quantity is not distinct from original_quantity from inventory where product_id=item),'physical stock unchanged');
 perform public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Retry"}');
 perform pg_temp.assert_true((select count(*)=1 from order_history where order_id=oid and event='customer_cancelled'),'idempotent cancellation');
 perform pg_temp.expect_admin_error(who,'delivery',jsonb_build_object('id',oid,'revision',1,'fulfillment_status','processing'),'ORDER_LOCKED');
 perform public.settle_sandbox_order(oid,100000,'TEST-LATE-'||oid,'paid','{}');
 perform pg_temp.assert_true((select status='paid' and order_state='payment_review' and fulfillment_status='on_hold' from orders where id=oid),'late payment needs review');
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":1,"reason":"Retry after payment"}','ORDER_LOCKED');

 -- A stale unpaid screen must request review once the payment is actually paid.
 foreach delivery in array array['unconfirmed','processing','on_hold'] loop
  oid:=pg_temp.sample_order(who,'paid','confirmed',delivery,false);
  result:=public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}');
  perform pg_temp.assert_true((result->>'cancellationRequested')::boolean and result->>'orderState'='confirmed','paid order requests cancellation');
  perform pg_temp.assert_true((select status='paid' and refund_status='not_required' and revision=1 from orders where id=oid),'payment and refund untouched while pending');
  perform public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Retry"}');
  perform pg_temp.assert_true((select count(*)=1 from order_requests where order_id=oid and kind='cancel'),'no duplicate requests');
  perform pg_temp.assert_true((select count(*)=1 from order_history where order_id=oid and event='customer_cancel'),'no duplicate audit');
  perform pg_temp.expect_admin_error(who,'delivery',jsonb_build_object('id',oid,'revision',1,'fulfillment_status','shipped'),'CANCELLATION_PENDING');
  select id into rid from order_requests where order_id=oid and kind='cancel';
  perform pg_temp.expect_admin_error(gen_random_uuid(),'resolve-request',jsonb_build_object('id',oid,'revision',1,'request_id',rid,'decision','approved'),'ADMIN_REQUIRED');
  perform public.admin_commerce_action(who,'resolve-request',jsonb_build_object('id',oid,'revision',1,'request_id',rid,'decision','approved'));
  perform pg_temp.assert_true((select status='paid' and order_state='cancelled' and refund_status='pending' and not cancellation_requested from orders where id=oid),'approval cancels order but refund remains pending');
  perform pg_temp.expect_admin_error(who,'confirm-refund',jsonb_build_object('id',oid,'revision',2,'reference','REF-123'),'REFUND_CONFIRMATION_REQUIRED');
  perform pg_temp.expect_admin_error(gen_random_uuid(),'confirm-refund',jsonb_build_object('id',oid,'revision',2,'reference','REF-123','refund_confirmed',true),'ADMIN_REQUIRED');
  perform public.admin_commerce_action(who,'confirm-refund',jsonb_build_object('id',oid,'revision',2,'reference','REF-'||oid,'refund_confirmed',true));
  perform pg_temp.assert_true((select status='paid' and refund_status='refunded' and revision=3 from orders where id=oid),'explicit admin refund record preserves payment history');
 end loop;
 oid:=pg_temp.sample_order(who,'paid','confirmed','processing');
 perform public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}');
 select id into rid from order_requests where order_id=oid and kind='cancel';
 perform public.admin_commerce_action(who,'resolve-request',jsonb_build_object('id',oid,'revision',1,'request_id',rid,'decision','declined'));
 perform pg_temp.assert_true((select status='paid' and order_state='confirmed' and not cancellation_requested from orders where id=oid),'decline keeps the paid order active');
 perform public.admin_commerce_action(who,'delivery',jsonb_build_object('id',oid,'revision',2,'fulfillment_status','shipped'));
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":3,"reason":"Changed my mind"}','ORDER_LOCKED');
 foreach delivery in array array['shipped','delivered'] loop
  oid:=pg_temp.sample_order(who,'paid','confirmed',delivery);
  perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}','ORDER_LOCKED');
 end loop;
 oid:=pg_temp.sample_order(who,'paid','confirmed');
 perform public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}');
 select id into rid from order_requests where order_id=oid and kind='cancel';
 perform public.admin_commerce_action(who,'resolve-request',jsonb_build_object('id',oid,'revision',1,'request_id',rid,'decision','approved'));
 perform pg_temp.assert_true((select status='paid' and order_state='cancelled' and refund_status='pending' from orders where id=oid),'sandbox refund awaits simulation');
 perform pg_temp.expect_admin_error(who,'confirm-refund',jsonb_build_object('id',oid,'revision',2,'reference','REF-123','refund_confirmed',true),'REFUND_NOT_PENDING');
 perform pg_temp.expect_admin_error(gen_random_uuid(),'complete-demo-refund',jsonb_build_object('id',oid,'revision',2),'ADMIN_REQUIRED');
 perform public.admin_commerce_action(who,'complete-demo-refund',jsonb_build_object('id',oid,'revision',2));
 perform pg_temp.assert_true((select status='paid' and order_state='cancelled' and refund_status='refunded' and refund_completed_at is not null from orders where id=oid),'completed demo preserves paid history and saves completion time');
 perform pg_temp.expect_admin_error(who,'complete-demo-refund',jsonb_build_object('id',oid,'revision',3),'DEMO_REFUND_NOT_PENDING');


 oid:=pg_temp.sample_order(who);
 update orders set expires_at=now()-interval '1 second' where id=oid;
 insert into stock_reservations(order_id,product_id,quantity,state,expires_at) values(oid,item,1,'held',now()-interval '1 second');
 result:=public.customer_order_action(who,oid,'read','{}');
 perform pg_temp.assert_true(result->>'orderState'='cancelled' and result->>'cancellationReason'='payment_timeout','deadline creates cancelled order on read');
 perform pg_temp.assert_true((select status='cancelled' and revision=1 from orders where id=oid),'timeout updates payment status and revision');
 perform pg_temp.assert_true((select state='released' from stock_reservations where order_id=oid),'timeout releases stock');
 perform public.expire_commerce_orders();
 perform pg_temp.assert_true((select count(*)=1 from order_history where order_id=oid and event='payment_timeout'),'expiry is idempotent');
 perform public.settle_sandbox_order(oid,100000,'TEST-TIMEOUT-LATE-'||oid,'paid','{}');
 perform pg_temp.assert_true((select status='paid' and order_state='payment_review' and fulfillment_status='on_hold' from orders where id=oid),'payment after timeout cannot reopen fulfilment');
 oid:=pg_temp.sample_order(who,'paid','confirmed');
 update orders set expires_at=now()-interval '1 second' where id=oid;
 perform public.expire_commerce_orders();
 perform pg_temp.assert_true((select status='paid' and order_state='confirmed' from orders where id=oid),'paid orders never time out');
 oid:=pg_temp.sample_order(who);
 update orders set expires_at=now()+interval '1 second' where id=oid;
 perform public.expire_commerce_orders();
 perform pg_temp.assert_true((select status='pending' from orders where id=oid),'not cancelled before deadline');
 oid:=pg_temp.sample_order(who,'pending','confirmed');
 update orders set payment_method='cod_sandbox',expires_at=null where id=oid;
 perform public.customer_order_action(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}');
 perform pg_temp.assert_true((select order_state='cancelled' from orders where id=oid),'unconfirmed unpaid COD can cancel');
 oid:=pg_temp.sample_order(who,'pending','confirmed','processing');
 update orders set fulfillment_status='on_hold',customer_cancellation_locked=false where id=oid;
 perform pg_temp.assert_true((select customer_cancellation_locked from orders where id=oid),'sticky direct-cancel lock preserved');
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}','ORDER_ALREADY_CONFIRMED');
 oid:=pg_temp.sample_order(who);
 update orders set commerce_version=2 where id=oid;
 perform pg_temp.expect_order_error(who,oid,'cancel','{"revision":0,"reason":"Changed my mind"}','LEGACY_ORDER_CONTACT_STORE');
 perform pg_temp.assert_true(not has_function_privilege('anon','public.customer_order_action(uuid,uuid,text,jsonb)','execute'),'anonymous RPC blocked');
 perform pg_temp.assert_true(not has_function_privilege('authenticated','public.customer_order_action(uuid,uuid,text,jsonb)','execute'),'browser cannot forge actor');
end $$;
select 'PASS: cancellation, paid requests, approval/decline, refunds, timeout, stock, retries, late payment, access control' as result;
rollback;
