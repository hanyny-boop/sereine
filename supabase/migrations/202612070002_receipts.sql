begin;
create table public.order_receipts (
 id uuid primary key default gen_random_uuid(),order_id uuid not null unique references public.orders(id),user_id uuid not null references auth.users(id),
 number text not null unique,document jsonb not null,recipient text not null default '',
 email_status text not null check(email_status in('no_email','pending','sending','sent','retry','manual_review')),
 attempts integer not null default 0,first_attempt_at timestamptz,locked_until timestamptz,provider_id text,
 created_at timestamptz not null default now(),sent_at timestamptz
);
alter table public.order_receipts enable row level security;
create policy "Own payment receipt" on public.order_receipts for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()));
revoke insert,update,delete on public.order_receipts from anon,authenticated;
grant select on public.order_receipts to authenticated;
grant select,update on public.order_receipts to service_role;
create function public.issue_order_receipt() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare lines jsonb;
begin
 if new.status='paid' and new.order_state not in('payment_review','cancelled','expired') and new.payment_mode='sepay_sandbox' then
  select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'productId',i.product_id,'quantity',i.quantity,'price',i.unit_price) order by i.product_id),'[]') into lines from order_items i left join products p on p.id=i.product_id where i.order_id=new.id;
  insert into order_receipts(order_id,user_id,number,document,recipient,email_status)
  values(new.id,new.user_id,'TEST-'||new.payment_code,jsonb_build_object('orderId',new.id,'code',new.payment_code,'name',new.customer_name,'items',lines,'before',new.subtotal_before_discounts,'savings',new.promotion_savings,'shipping',new.shipping_fee,'total',new.total,'currency','VND','issuedAt',now(),'isTest',true),coalesce(new.customer_email,''),case when coalesce(new.customer_email,'')='' then 'no_email' else 'pending' end)
  on conflict(order_id) do nothing;
 end if;
 return new;
end $$;
create trigger issue_verified_receipt after update of status,order_state on public.orders for each row execute function public.issue_order_receipt();
-- Worker leases one document at a time. A stable provider idempotency key covers crash/retry.
create function public.claim_receipt(p_id uuid default null) returns setof public.order_receipts language plpgsql security definer set search_path=public,pg_temp as $$
declare claimed uuid;
begin
 update order_receipts set email_status='manual_review',locked_until=null where email_status in('retry','pending','sending') and (first_attempt_at<now()-interval '23 hours' or attempts>=8 and (locked_until is null or locked_until<now()));
 select id into claimed from order_receipts where (p_id is null or id=p_id) and recipient<>'' and attempts<8 and (email_status in('pending','retry') or email_status='sending' and locked_until<now()) and (locked_until is null or locked_until<now()) order by created_at for update skip locked limit 1;
 if claimed is null then return;end if;
 return query update order_receipts set email_status='sending',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),locked_until=now()+interval '5 minutes' where id=claimed returning *;
end $$;
revoke all on function public.claim_receipt(uuid) from public,anon,authenticated;
grant execute on function public.claim_receipt(uuid) to service_role;
-- Keep the legacy refund recorder from bypassing the case ledger.
alter function public.admin_commerce_action(uuid,text,jsonb) rename to admin_commerce_action_before_cases;
create function public.admin_commerce_action(p_actor uuid,p_action text,p_record jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_action='confirm-refund' then
  perform 1 from orders where id=(p_record->>'id')::uuid for update;
  if exists(select 1 from after_sales_cases where order_id=(p_record->>'id')::uuid and status not in('declined','withdrawn')) then raise exception 'USE_AFTER_SALES_CASE';end if;
 end if;
 return admin_commerce_action_before_cases(p_actor,p_action,p_record);
end $$;
revoke all on function public.admin_commerce_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_commerce_action(uuid,text,jsonb) to service_role;
commit;
