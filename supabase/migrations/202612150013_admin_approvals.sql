begin;
create function public.admin_pending_tasks() returns table(task_id text,kind text,submitted timestamptz,code text,customer text,test boolean,order_id uuid)
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 return query
 select r.id::text,case when r.kind='cancel' and o.status='paid' then 'cancel_paid' else r.kind end,r.created_at,o.payment_code::text,o.customer_name::text,o.is_test,o.id
 from order_requests r join orders o on o.id=r.order_id where r.status='pending'
 union all
 select o.id::text,case when o.order_state='cancelled' then 'repay' when o.order_state='awaiting_details' then 'quote' else 'confirm' end,
 coalesce((select max(h.created_at) from order_history h where h.order_id=o.id and h.event='admin_resolve-request' and o.order_state='cancelled'),o.paid_at,o.created_at),o.payment_code::text,o.customer_name::text,o.is_test,o.id
 from orders o where
 (o.order_state='cancelled' and o.status='paid' and o.refund_status='pending' and not exists(select 1 from after_sales_cases c where c.order_id=o.id and c.status not in('withdrawn','declined')))
 or (o.order_state='awaiting_details' and o.status='pending' and (o.expires_at is null or o.expires_at>now()))
 or (o.order_state='confirmed' and o.shipping_method is distinct from 'exam' and o.fulfillment_status='unconfirmed'
 and (o.status='paid' or o.payment_method='cod_sandbox') and not exists(select 1 from order_requests r where r.order_id=o.id and r.status='pending'))
 union all
 select c.id::text,c.kind,c.updated_at,o.payment_code::text,o.customer_name::text,c.is_test,c.order_id
 from after_sales_cases c join orders o on o.id=c.order_id
 where c.status not in('refunded','exchanged','resolved','declined','withdrawn')
 order by 3,1;
end $$;
revoke all on function public.admin_pending_tasks() from public,anon;
grant execute on function public.admin_pending_tasks() to authenticated;
notify pgrst,'reload schema';
commit;
