begin;
insert into public.products(id,slug,name,category,mood,material,price,image,catalog_source,product_type,description) values
 (910001,'sereine-sand','SEREINE · Sand','Digital','Cozy','PNG',1000,'/sand.svg','palette','palette','Living room colour guide'),
 (910002,'sereine-mist','SEREINE · Mist','Digital','Calm','PNG',1000,'/mist.svg','palette','palette','Bedroom colour guide'),
 (910003,'sereine-grove','SEREINE · Grove','Digital','Minimal','PNG',1000,'/grove.svg','palette','palette','Study colour guide');

create function public.create_palette_order(p_user uuid,p_product bigint,p_request uuid,p_name text,p_email text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype;
begin
 perform pg_advisory_xact_lock(20261022,1);
 perform expire_commerce_orders();
 if p_user is null or p_request is null or p_product not in (910001,910002,910003) or not exists(
  select 1 from products where id=p_product and active and purchase_enabled and price=1000 and catalog_source='palette'
 ) then raise exception 'PRODUCT_UNAVAILABLE';end if;
 select * into o from orders where checkout_request_id=p_request;
 if found then
  if o.user_id is distinct from p_user or o.shipping_method<>'digital' or o.request_fingerprint is distinct from 'palette-'||p_product then raise exception 'REQUEST_CONFLICT';end if;
  return commerce_order_result(o.id);
 end if;
 if exists(select 1 from orders where user_id=p_user and shipping_method='digital' and request_fingerprint='palette-'||p_product
  and status in ('paid','pending') and order_state<>'cancelled') then raise exception 'PALETTE_EXISTS';end if;
 if (select count(*) from orders where user_id=p_user and shipping_method='digital' and created_at>now()-interval '1 day')>=12 then raise exception 'TOO_MANY_OPEN_ORDERS';end if;
 insert into orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,
 checkout_request_id,payment_mode,is_test,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,payment_method,expires_at,request_fingerprint,checkout_source)
 values(p_user,left(coalesce(nullif(trim(p_name),''),'SEREINE'),100),'',coalesce(p_email,''),'Digital download','',1000,'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),1000,
 p_request,'sepay_live',false,3,'awaiting_payment','digital','digital',0,'sepay_live',now()+interval '30 minutes','palette-'||p_product,'buy_now') returning * into o;
 insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price) values(o.id,p_product,1,1000,1000);
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user,'order_created','{"isTest":false,"digital":true}');
 return commerce_order_result(o.id);
end $$;
revoke all on function public.create_palette_order(uuid,bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_palette_order(uuid,bigint,uuid,text,text) to service_role;
-- Reject mixed baskets, including direct API requests for a simulated payment.
create function public.check_palette_item() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.product_id in(910001,910002,910003) and not exists(select 1 from orders where id=new.order_id and shipping_method='digital'
  and payment_mode='sepay_live' and not is_test and total=1000 and shipping_fee=0 and new.quantity=1 and new.unit_price=1000) then raise exception 'INVALID_DIGITAL_ORDER';end if;
 return new;
end $$;
create trigger check_palette_item before insert or update on public.order_items for each row execute function public.check_palette_item();
create function public.deliver_palette() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.shipping_method='digital' and new.order_state='confirmed' and new.status='paid' and old.status<>'paid' then
  if not exists(select 1 from payment_events where order_id=new.id and payload->>'provider'='sepay_live' and payload->>'status'='CAPTURED'
   and payload->>'invoice'=new.payment_code and (payload->>'amount')::numeric=new.total) then raise exception 'PAYMENT_MISMATCH';end if;
  new.fulfillment_status:='delivered';
  new.customer_cancellation_locked:=true;
 end if;
 return new;
end $$;
create trigger digital_delivery before update of status on public.orders for each row execute function public.deliver_palette();
notify pgrst,'reload schema';
commit;
