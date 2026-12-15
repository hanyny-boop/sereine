begin;
alter table public.orders add column if not exists subtotal_before_discounts bigint;
alter table public.orders add column if not exists promotion_savings bigint not null default 0;
alter table public.orders add column if not exists promotion_id text;
alter table public.orders add column if not exists checkout_request_id uuid;
create unique index if not exists orders_checkout_request_id_idx on public.orders(checkout_request_id);
alter table public.order_items add column if not exists original_unit_price bigint;
alter table public.order_items add column if not exists promotion_savings bigint not null default 0;
alter table public.order_items add column if not exists promotion_id text;

-- Called only by the Edge Function with its server-side campaign configuration.
-- PostgreSQL time and current product rows are authoritative.
create or replace function public.quote_cart_v2(p_items jsonb,p_promotion jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  line record; product public.products%rowtype;
  unit_saving bigint; unit_price bigint; before_total bigint:=0; savings_total bigint:=0;
  priced_at timestamptz:=clock_timestamp();
  promo_active boolean:=false; promo_id text; lines jsonb:='[]'::jsonb; fingerprint text:='';
begin
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Invalid order items';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) i where
    coalesce(i->>'product_id','') !~ '^[1-9][0-9]{0,14}$' or
    coalesce(i->>'quantity','') !~ '^[1-9][0-9]?$') then raise exception 'Invalid quantity or product'; end if;
  promo_active:=coalesce((p_promotion->>'enabled')::boolean,false)
    and (p_promotion->>'percent')::integer=10
    and priced_at>=(p_promotion->>'startsAt')::timestamptz
    and priced_at<(p_promotion->>'endsAt')::timestamptz;
  for line in select (i->>'product_id')::bigint id,sum((i->>'quantity')::integer)::integer qty
    from jsonb_array_elements(p_items) i group by 1 order by 1 loop
    if line.qty>99 then raise exception 'Invalid quantity'; end if;
    select * into product from public.products where id=line.id;
    if not found or not product.active or product.purchase_enabled=false or product.price_status='indicative' or product.price<=0 then
      raise exception 'Product unavailable';
    end if;
    promo_id:=null;unit_saving:=0;
    if promo_active and coalesce(p_promotion->'productIds','[]'::jsonb) @> to_jsonb(array[product.id]) then
      unit_saving:=round(product.price::numeric*0.1)::bigint;promo_id:=p_promotion->>'id';
    end if;
    unit_price:=product.price-unit_saving;
    before_total:=before_total+product.price*line.qty;savings_total:=savings_total+unit_saving*line.qty;
    lines:=lines||jsonb_build_array(jsonb_build_object('productId',product.id,'quantity',line.qty,
      'base',product.price,'price',unit_price,'saving',unit_saving,'onSale',unit_saving>0,'promotionId',promo_id));
    fingerprint:=fingerprint||case when fingerprint='' then '' else '|' end||
      product.id||':'||line.qty||':'||product.price||':'||unit_price||':'||coalesce(promo_id,'');
  end loop;
  if before_total>9007199254740991 or before_total-savings_total<=0 then raise exception 'Invalid total'; end if;
  return jsonb_build_object('lines',lines,'before',before_total,'savings',savings_total,
    'total',before_total-savings_total,'fingerprint',fingerprint,'serverTime',priced_at);
end $$;
revoke all on function public.quote_cart_v2(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.quote_cart_v2(jsonb,jsonb) to service_role;

create or replace function public.create_order_v2(
  p_user_id uuid,p_customer jsonb,p_items jsonb,p_promotion jsonb,
  p_expected text,p_code text,p_request_id uuid
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare quote jsonb; new_order public.orders%rowtype; item jsonb;
begin
  if p_user_id is null or p_request_id is null then raise exception 'Sign in required'; end if;
  -- Lock this request to make network retries idempotent.
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  select * into new_order from public.orders where checkout_request_id=p_request_id;
  if found then
    if new_order.user_id is distinct from p_user_id then raise exception 'Invalid request'; end if;
    return jsonb_build_object('orderId',new_order.id,'token',new_order.payment_token,'code',new_order.payment_code,
      'total',new_order.total,'before',new_order.subtotal_before_discounts,'savings',new_order.promotion_savings);
  end if;
  -- Lock only the selected product rows; reprice and write the order in one transaction.
  if jsonb_typeof(p_items)<>'array' then raise exception 'Invalid order items'; end if;
  perform id from public.products where id in
    (select (i->>'product_id')::bigint from jsonb_array_elements(p_items) i) order by id for share;
  quote:=public.quote_cart_v2(p_items,p_promotion);
  if p_expected is null or p_expected<>quote->>'fingerprint' then
    return jsonb_build_object('code','PRICE_CHANGED','quote',quote);
  end if;
  insert into public.orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,
    payment_code,subtotal_before_discounts,promotion_savings,promotion_id,checkout_request_id)
  values(p_user_id,trim(p_customer->>'name'),trim(p_customer->>'phone'),trim(p_customer->>'email'),
    trim(p_customer->>'address'),left(coalesce(p_customer->>'note',''),1000),(quote->>'total')::bigint,
    p_code,(quote->>'before')::bigint,(quote->>'savings')::bigint,
    case when (quote->>'savings')::bigint>0 then p_promotion->>'id' else null end,p_request_id)
  returning * into new_order;
  for item in select * from jsonb_array_elements(quote->'lines') loop
    insert into public.order_items(order_id,product_id,quantity,unit_price,original_unit_price,promotion_savings,promotion_id)
    values(new_order.id,(item->>'productId')::bigint,(item->>'quantity')::integer,
      (item->>'price')::bigint,(item->>'base')::bigint,(item->>'saving')::bigint,item->>'promotionId');
  end loop;
  return jsonb_build_object('orderId',new_order.id,'token',new_order.payment_token,'code',new_order.payment_code,
    'total',new_order.total,'before',new_order.subtotal_before_discounts,'savings',new_order.promotion_savings);
end $$;
revoke all on function public.create_order_v2(uuid,jsonb,jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.create_order_v2(uuid,jsonb,jsonb,jsonb,text,text,uuid) to service_role;
commit;
