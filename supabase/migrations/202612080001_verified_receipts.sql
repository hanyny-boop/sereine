begin;
alter table public.order_receipts
 add column email_language text not null default 'en' check(email_language in('en','vi')),
 add column einvoice_status text not null default 'not_requested' check(einvoice_status in('not_requested','processing','issued','manual_review')),
 add column einvoice_tracking text,
 add column einvoice_requested_at timestamptz,
 add column einvoice_checked_at timestamptz,
 add column einvoice_locked_until timestamptz,
 add column einvoice_data jsonb,
 add column email_attachment jsonb;
drop function public.claim_receipt(uuid);
create function public.claim_receipt(p_id uuid default null,p_require_invoice boolean default false) returns setof public.order_receipts
language plpgsql security definer set search_path=public,pg_temp as $$
declare claimed uuid;
begin
 update order_receipts set email_status='manual_review',locked_until=null where email_status in('retry','pending','sending') and (first_attempt_at<now()-interval '23 hours' or attempts>=8 and (locked_until is null or locked_until<now()));
 select id into claimed from order_receipts where (p_id is null or id=p_id) and recipient<>'' and attempts<8
  and (not p_require_invoice or einvoice_status='issued')
  and (email_status in('pending','retry') or email_status='sending' and locked_until<now()) and (locked_until is null or locked_until<now()) order by created_at for update skip locked limit 1;
 if claimed is null then return;end if;
 return query update order_receipts set email_status='sending',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),locked_until=now()+interval '5 minutes' where id=claimed returning *;
end $$;
revoke all on function public.claim_receipt(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_receipt(uuid,boolean) to service_role;

-- Used only by trusted functions after checking the order owner. Backfill older
-- paid orders from the stored gateway event, never from a return URL or browser total.
create function public.ensure_verified_receipt(p_order_id uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; e payment_events%rowtype; lines jsonb; receipt_id uuid; evidence jsonb;
begin
 select * into o from orders where id=p_order_id for update;
 if not found or o.status<>'paid' or o.payment_mode<>'sepay_sandbox' then return null;end if;
 select * into e from payment_events where order_id=o.id
  and payload->>'provider'='sepay_sandbox' and payload->>'status'='CAPTURED'
  and payload->>'invoice'=o.payment_code and (payload->>'amount')::numeric=o.total
  order by created_at limit 1;
 if not found then return null;end if;
 evidence:=jsonb_build_object('provider','SePay Sandbox','orderId',e.payload->>'order_id',
  'transactionId',e.payload->>'transaction_id','eventId',e.id,'status','CAPTURED',
  'amount',o.total,'verifiedAt',coalesce(o.paid_at,e.created_at));
 if o.order_state not in('payment_review','cancelled','expired') then
  select coalesce(jsonb_agg(jsonb_build_object('name',p.name,'productId',i.product_id,'quantity',i.quantity,'price',i.unit_price) order by i.product_id),'[]') into lines
   from order_items i left join products p on p.id=i.product_id where i.order_id=o.id;
  insert into order_receipts(order_id,user_id,number,document,recipient,email_status)
  values(o.id,o.user_id,'TEST-'||o.payment_code,jsonb_build_object('orderId',o.id,'code',o.payment_code,'name',o.customer_name,
   'items',lines,'before',o.subtotal_before_discounts,'savings',o.promotion_savings,'shipping',o.shipping_fee,'total',o.total,
   'currency','VND','issuedAt',coalesce(o.paid_at,e.created_at),'isTest',true,'payment',evidence),coalesce(o.customer_email,''),
   case when coalesce(o.customer_email,'')='' then 'no_email' else 'pending' end) on conflict(order_id) do nothing;
 end if;
 -- Add provenance to old documents, preserving the original commercial snapshot.
 update order_receipts set document=document||jsonb_build_object('payment',evidence)
  where order_id=o.id and not(document ? 'payment');
 return (select id from order_receipts where order_id=o.id);
end $$;

-- Receipts require stored gateway evidence, including when an admin changes status.
create or replace function public.issue_order_receipt() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform ensure_verified_receipt(new.id);
 return new;
end $$;

create function public.prepare_receipt_email(p_actor uuid,p_id uuid,p_recipient text,p_language text default 'en') returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r order_receipts%rowtype;
begin
 select * into r from order_receipts where id=p_id for update;
 if not found or (r.user_id<>p_actor and not exists(select 1 from admin_users where user_id=p_actor)) then raise exception 'RECEIPT_NOT_FOUND';end if;
 p_recipient:=trim(p_recipient);
 if length(p_recipient)>254 or p_recipient!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_RECEIPT_EMAIL';end if;
 -- A retry must use the same recipient/content and provider idempotency key.
 if r.attempts>0 and (p_recipient<>r.recipient or p_language<>r.email_language) then raise exception 'RECEIPT_EMAIL_LOCKED';end if;
 update order_receipts set recipient=p_recipient,email_language=case when p_language='vi' then 'vi' else 'en' end,
  email_status=case when email_status='no_email' then 'pending' else email_status end where id=p_id;
end $$;

create function public.claim_receipt_invoice(p_id uuid) returns setof public.order_receipts
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 return query update order_receipts r set einvoice_status='processing',einvoice_locked_until=now()+interval '1 minute',
  einvoice_checked_at=now()
 where r.id=p_id and r.document->'payment'->>'status'='CAPTURED' and r.einvoice_status in('not_requested','processing')
  and (r.einvoice_locked_until is null or r.einvoice_locked_until<now())
  and (r.einvoice_checked_at is null or r.einvoice_checked_at<now()-interval '5 seconds')
  and exists(select 1 from orders o where o.id=r.order_id and o.status='paid' and o.payment_mode='sepay_sandbox' and o.order_state not in('payment_review','cancelled','expired')) returning r.*;
end $$;
revoke all on function public.ensure_verified_receipt(uuid),public.prepare_receipt_email(uuid,uuid,text,text),public.claim_receipt_invoice(uuid) from public,anon,authenticated;
grant execute on function public.ensure_verified_receipt(uuid),public.prepare_receipt_email(uuid,uuid,text,text),public.claim_receipt_invoice(uuid) to service_role;
commit;
