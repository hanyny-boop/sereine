begin;

alter table public.orders add column refund_completed_at timestamptz;

create function public.order_cancellation_refund_progress() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if old.order_state is distinct from 'cancelled' and new.order_state='cancelled'
    and new.status='paid' and new.is_test and new.payment_mode='sepay_sandbox'
    and new.payment_method='sepay_sandbox' and new.cancellation_reason='store_approved' then
  new.refund_status:='pending';
 end if;
 if new.refund_status='refunded' and old.refund_status is distinct from new.refund_status then
  new.refund_completed_at:=now();
 end if;
 return new;
end $$;

create trigger order_cancellation_refund_progress before update of order_state,refund_status on public.orders
for each row execute function public.order_cancellation_refund_progress();
revoke all on function public.order_cancellation_refund_progress() from public,anon,authenticated;

-- Existing approved sandbox cancellations can also complete the simulation.
update public.orders set refund_status='pending',revision=revision+1
where order_state='cancelled' and status='paid' and is_test and payment_mode='sepay_sandbox'
 and payment_method='sepay_sandbox' and cancellation_reason='store_approved' and refund_status='not_required';

alter function public.admin_commerce_action(uuid,text,jsonb) rename to admin_commerce_action_before_refund_demo;

create function public.admin_commerce_action(p_actor uuid,p_action text,p_record jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype;
begin
 if p_action<>'complete-demo-refund' then
  return admin_commerce_action_before_refund_demo(p_actor,p_action,p_record);
 end if;
 if not exists(select 1 from admin_users where user_id=p_actor) then raise exception 'ADMIN_REQUIRED';end if;
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=(p_record->>'id')::uuid for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 if o.revision is distinct from (p_record->>'revision')::integer then raise exception 'ORDER_CHANGED';end if;
 if o.is_test is not true or o.payment_mode is distinct from 'sepay_sandbox'
    or o.payment_method is distinct from 'sepay_sandbox' or o.order_state is distinct from 'cancelled'
    or o.status is distinct from 'paid' or o.refund_status is distinct from 'pending' then
  raise exception 'DEMO_REFUND_NOT_PENDING';
 end if;
 update orders set refund_status='refunded',revision=revision+1 where id=o.id;
 insert into order_history(order_id,actor_id,event,detail)
 values(o.id,p_actor,'admin_complete-demo-refund',jsonb_build_object('simulated',true,'amount',o.total));
 insert into admin_activity(actor_id,action,target) values(p_actor,'commerce_complete-demo-refund',o.id::text);
 return jsonb_build_object('saved',true);
end $$;

revoke all on function public.admin_commerce_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_commerce_action(uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
