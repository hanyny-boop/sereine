begin;
-- Payment confirmation and store confirmation are independent. Once the store
-- starts preparing an order, moving it back/on hold must not reopen cancellation.
alter table public.orders add column if not exists customer_cancellation_locked boolean not null default false;
update public.orders o set customer_cancellation_locked=true
where not o.customer_cancellation_locked and (
 o.fulfillment_status in('processing','shipped','delivered') or exists(
  select 1 from public.order_history h where h.order_id=o.id and h.event='admin_delivery'
   and h.detail->>'fulfillment_status' in('processing','shipped','delivered')
 ));
create or replace function public.lock_customer_cancellation() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' then
  new.customer_cancellation_locked:=old.customer_cancellation_locked or new.customer_cancellation_locked
   or old.fulfillment_status in('processing','shipped','delivered') or new.fulfillment_status in('processing','shipped','delivered');
 else
  new.customer_cancellation_locked:=new.customer_cancellation_locked or new.fulfillment_status in('processing','shipped','delivered');
 end if;
 return new;
end $$;
drop trigger if exists lock_customer_cancellation on public.orders;
create trigger lock_customer_cancellation before insert or update on public.orders
 for each row execute function public.lock_customer_cancellation();
revoke all on function public.lock_customer_cancellation() from public,anon,authenticated;

create or replace function public.customer_order_action(p_actor uuid,p_id uuid,p_action text,p_record jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; q jsonb; items jsonb; ln jsonb; c jsonb; expiry timestamptz;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 select * into o from orders where id=p_id and user_id=p_actor for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 if p_action='read' then return commerce_order_result(o.id);end if;
 if o.commerce_version<>3 then raise exception 'LEGACY_ORDER_CONTACT_STORE';end if;
 if p_action='cancel' and o.order_state='cancelled' then return commerce_order_result(o.id);end if;
 if p_action='cancel' and (o.customer_cancellation_locked or o.fulfillment_status in('processing','shipped','delivered')) then raise exception 'ORDER_ALREADY_CONFIRMED';end if;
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
  if (q->>'savings')::bigint>0 then expiry:=least(expiry,(c->>'endsAt')::timestamptz);end if;
  for ln in select * from jsonb_array_elements(q->'lines') loop
   update order_items set unit_price=(ln->>'price')::bigint,original_unit_price=(ln->>'base')::bigint,promotion_savings=(ln->>'saving')::bigint,promotion_id=ln->>'promotionId' where order_id=p_id and product_id=(ln->>'productId')::bigint;
  end loop;
  update orders set total=(q->>'finalTotal')::bigint,subtotal_before_discounts=(q->>'before')::bigint,promotion_savings=(q->>'savings')::bigint,
   order_state=case when payment_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,expires_at=case when payment_method='cod_sandbox' then null else expiry end,revision=revision+1 where id=p_id;
  perform reserve_commerce_order(p_id);
 elsif p_action='cancel' then
  if o.status not in('pending','paid') or o.fulfillment_status not in('unconfirmed','on_hold')
    or o.order_state not in('awaiting_details','ready_for_review','awaiting_payment','confirmed') then raise exception 'ORDER_LOCKED';end if;
  if length(trim(coalesce(p_record->>'reason',''))) not between 3 and 500 then raise exception 'REASON_REQUIRED';end if;
  update orders set order_state='cancelled',status=case when status='paid' then status else 'cancelled' end,
    refund_status=case when status='paid' and not is_test then 'pending' else 'not_required' end,
    cancellation_requested=false,expires_at=null,revision=revision+1 where id=p_id;
  update stock_reservations set state='released' where order_id=p_id and state='held';
  update order_requests set status='approved' where order_id=p_id and kind='cancel' and status='pending';
  insert into order_history(order_id,actor_id,event,detail)
    values(p_id,p_actor,'customer_cancelled',jsonb_build_object('reason',trim(p_record->>'reason'),'refund_status',case when o.status='paid' and not o.is_test then 'pending' else 'not_required' end));
  return commerce_order_result(p_id);
 elsif p_action='address' then
  if length(trim(coalesce(p_record->>'address',''))) not between 12 and 300 then raise exception 'ADDRESS_REQUIRED';end if;
  insert into order_requests(order_id,kind,value) values(p_id,'address',trim(p_record->>'address')) on conflict do nothing;
  update orders set revision=revision+1 where id=p_id;
 else raise exception 'INVALID_ACTION';end if;
 insert into order_history(order_id,actor_id,event,detail) values(p_id,p_actor,'customer_'||p_action,p_record-'fingerprint');
 return commerce_order_result(p_id);
end $$;

-- The browser cannot supply a different actor directly to this RPC.
revoke all on function public.customer_order_action(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.customer_order_action(uuid,uuid,text,jsonb) to service_role;
commit;
