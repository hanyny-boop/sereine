begin;
alter table public.orders add column if not exists payment_mode text not null default 'bank_transfer';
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
      'total',new_order.total,'before',new_order.subtotal_before_discounts,'savings',new_order.promotion_savings,'paymentMode',new_order.payment_mode);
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
    payment_code,subtotal_before_discounts,promotion_savings,promotion_id,checkout_request_id,payment_mode)
  values(p_user_id,trim(p_customer->>'name'),trim(p_customer->>'phone'),trim(p_customer->>'email'),
    trim(p_customer->>'address'),left(coalesce(p_customer->>'note',''),1000),(quote->>'total')::bigint,
    p_code,(quote->>'before')::bigint,(quote->>'savings')::bigint,
    case when (quote->>'savings')::bigint>0 then p_promotion->>'id' else null end,p_request_id,'sepay_sandbox')
  returning * into new_order;
  for item in select * from jsonb_array_elements(quote->'lines') loop
    insert into public.order_items(order_id,product_id,quantity,unit_price,original_unit_price,promotion_savings,promotion_id)
    values(new_order.id,(item->>'productId')::bigint,(item->>'quantity')::integer,
      (item->>'price')::bigint,(item->>'base')::bigint,(item->>'saving')::bigint,item->>'promotionId');
  end loop;
  return jsonb_build_object('orderId',new_order.id,'token',new_order.payment_token,'code',new_order.payment_code,
    'total',new_order.total,'before',new_order.subtotal_before_discounts,'savings',new_order.promotion_savings,'paymentMode',new_order.payment_mode);
end $$;
revoke all on function public.create_order_v2(uuid,jsonb,jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.create_order_v2(uuid,jsonb,jsonb,jsonb,text,text,uuid) to service_role;
commit;
