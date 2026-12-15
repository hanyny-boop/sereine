begin;
-- Keep payout details out of order exports, history, receipts and client-side drafts.
create table public.refund_destinations (
 order_id uuid primary key references public.orders(id) on delete cascade,
 bank text not null, account_no text not null, holder text not null
);
alter table public.refund_destinations enable row level security;
revoke all on public.refund_destinations from public,anon,authenticated;

alter function public.customer_order_action(uuid,uuid,text,jsonb) rename to customer_order_before_refund_details;
revoke all on function public.customer_order_before_refund_details(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.customer_order_action(p_actor uuid,p_id uuid,p_action text,p_record jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; result jsonb; dest jsonb:=p_record->'refundAccount';
 bank_name text:=trim(dest->>'bank'); num text:=trim(dest->>'number'); account_name text:=trim(dest->>'holder');
begin
 if dest is null then
  return customer_order_before_refund_details(p_actor,p_id,p_action,p_record);
 end if;
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id and user_id=p_actor for update;
 if not found or p_action is distinct from 'cancel' or o.is_test is not false or o.payment_mode is distinct from 'sepay_live'
  or o.status is distinct from 'paid' or o.order_state is distinct from 'confirmed' then raise exception 'ORDER_LOCKED';end if;
 if o.cancellation_requested then return commerce_order_result(o.id);end if;
 if coalesce(length(bank_name),0) not between 2 and 80 or coalesce(length(account_name),0) not between 2 and 100
  or coalesce(num,'') !~ '^[0-9]{4,20}$' or bank_name ~ '[[:cntrl:]]' or account_name ~ '[[:cntrl:][:digit:]]'
  or dest->>'confirmed' is distinct from 'true' then raise exception 'INVALID_REFUND_ACCOUNT';end if;
 result:=customer_order_before_refund_details(p_actor,p_id,p_action,p_record-'refundAccount');
 insert into refund_destinations(order_id,bank,account_no,holder) values(o.id,bank_name,num,account_name);
 return result;
end $$;
revoke all on function public.customer_order_action(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.customer_order_action(uuid,uuid,text,jsonb) to service_role;

create function public.read_refund_destination(p_order uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 return (select jsonb_build_object('bank',d.bank,'number',d.account_no,'holder',d.holder)
  from refund_destinations d join orders o on o.id=d.order_id
  where d.order_id=p_order and o.payment_mode='sepay_live' and not o.is_test and o.status='paid'
  and o.order_state='cancelled' and o.refund_status='pending');
end $$;
revoke all on function public.read_refund_destination(uuid) from public,anon;
grant execute on function public.read_refund_destination(uuid) to authenticated;

create function public.close_refund_destination() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='orders' then
  if new.refund_status='refunded' then delete from refund_destinations where order_id=new.id;end if;
 elsif new.kind='cancel' and new.status='declined' then delete from refund_destinations where order_id=new.order_id;
 end if;
 return new;
end $$;
revoke all on function public.close_refund_destination() from public,anon,authenticated;
create trigger clear_paid_refund after update of refund_status on public.orders for each row execute function public.close_refund_destination();
create trigger clear_declined_refund after update of status on public.order_requests for each row execute function public.close_refund_destination();

-- Prevent a second payout route for a cancelled order already in the refund queue.
create function public.check_refund_case() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.kind='refund' and exists(select 1 from orders where id=new.order_id and order_state='cancelled' and refund_status='pending')
 then raise exception 'REQUEST_ALREADY_OPEN';end if;
 return new;
end $$;
revoke all on function public.check_refund_case() from public,anon,authenticated;
create trigger prevent_parallel_refund before insert on public.after_sales_cases for each row execute function public.check_refund_case();

create function public.guard_refund_reference() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ref text:=upper(trim(new.detail->>'reference'));
begin
 if new.event='admin_confirm-refund' then
  if ref is null or ref !~ '^[A-Z0-9][A-Z0-9 ./_-]{2,119}$' then raise exception 'REFUND_CONFIRMATION_REQUIRED';end if;
  if exists(select 1 from order_history where event='admin_confirm-refund' and upper(trim(detail->>'reference'))=ref)
   or exists(select 1 from after_sales_cases where status='refunded' and not is_test and upper(trim(reference))=ref)
   then raise exception 'DUPLICATE_REFUND_REFERENCE';end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_refund_reference() from public,anon,authenticated;
create trigger unique_refund_reference before insert on public.order_history for each row execute function public.guard_refund_reference();
notify pgrst,'reload schema';
commit;
