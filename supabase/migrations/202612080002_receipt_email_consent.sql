begin;
-- A saved account/checkout email is a suggestion, never permission to send.
-- Existing receipts keep their original delivery history; none gains consent implicitly.
alter table public.order_receipts add column email_requested_at timestamptz;
create or replace function public.prepare_receipt_email(p_actor uuid,p_id uuid,p_recipient text,p_language text default 'en') returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r order_receipts%rowtype;
begin
 select * into r from order_receipts where id=p_id for update;
 if not found or r.user_id is distinct from p_actor then raise exception 'RECEIPT_NOT_FOUND';end if;
 if r.document->'payment'->>'status' is distinct from 'CAPTURED' then raise exception 'PAYMENT_NOT_VERIFIED';end if;
 p_recipient:=trim(p_recipient);
 if p_recipient is null or p_recipient='' or length(p_recipient)>254 or p_recipient!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_RECEIPT_EMAIL';end if;
 if p_language is null or p_language not in('en','vi') then raise exception 'INVALID_RECEIPT_LANGUAGE';end if;
 -- Retrying must preserve the original recipient, content and provider idempotency key.
 if r.attempts>0 and (p_recipient<>r.recipient or p_language<>r.email_language) then raise exception 'RECEIPT_EMAIL_LOCKED';end if;
 update order_receipts set recipient=p_recipient,email_language=p_language,
  email_requested_at=coalesce(email_requested_at,now()),
  email_status=case when email_status='no_email' then 'pending' else email_status end where id=p_id;
end $$;
create or replace function public.claim_receipt(p_id uuid default null,p_require_invoice boolean default false) returns setof public.order_receipts
language plpgsql security definer set search_path=public,pg_temp as $$
declare claimed uuid;
begin
 update order_receipts set email_status='manual_review',locked_until=null where email_requested_at is not null and email_status in('retry','pending','sending') and (first_attempt_at<now()-interval '23 hours' or attempts>=8 and (locked_until is null or locked_until<now()));
 select id into claimed from order_receipts where (p_id is null or id=p_id) and email_requested_at is not null and recipient<>'' and attempts<8
  and (not p_require_invoice or einvoice_status='issued')
  and (email_status in('pending','retry') or email_status='sending' and locked_until<now()) and (locked_until is null or locked_until<now()) order by created_at for update skip locked limit 1;
 if claimed is null then return;end if;
 return query update order_receipts set email_status='sending',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),locked_until=now()+interval '5 minutes' where id=claimed returning *;
end $$;
revoke all on function public.prepare_receipt_email(uuid,uuid,text,text),public.claim_receipt(uuid,boolean) from public,anon,authenticated;
grant execute on function public.prepare_receipt_email(uuid,uuid,text,text),public.claim_receipt(uuid,boolean) to service_role;
commit;
