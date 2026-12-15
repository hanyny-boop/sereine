-- Search is called only by the authenticated admin Edge Function.
-- Returning orders preserves PostgREST relations and pagination/count support.
create or replace function public.admin_order_search_text(value text)
returns text language sql immutable parallel safe set search_path = '' as $$
 select translate(lower(coalesce(value, '')), 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ', 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd');
$$;
revoke all on function public.admin_order_search_text(text) from public, anon, authenticated;
grant execute on function public.admin_order_search_text(text) to service_role;

create or replace function public.admin_search_orders(
 p_query text default '', p_stage text default 'all', p_payment text default 'all',
 p_kind text default 'all', p_from timestamptz default null, p_until timestamptz default null
) returns setof public.orders language sql stable security invoker set search_path = '' as $$
 select o.* from public.orders o
 cross join lateral (select case
  when o.order_state='cancelled' or o.status='cancelled' then 'cancelled'
  when o.order_state='payment_review' then 'payment_review'
  when o.order_state='expired' or o.status='expired' or (o.status='pending' and o.order_state in ('awaiting_details','ready_for_review','awaiting_payment') and o.expires_at<=now()) then 'expired'
  when o.status='failed' then 'failed'
  when o.fulfillment_status='delivered' then 'delivered'
  when o.fulfillment_status='shipped' then 'shipped'
  when o.fulfillment_status='on_hold' then 'on_hold'
  when o.customer_cancellation_locked or o.fulfillment_status='processing' then 'preparing'
  else 'confirmation' end as stage) s
 where (p_stage='all' or s.stage=p_stage)
 and (p_payment='all' or o.status=p_payment)
 and (p_kind='all' or (p_kind='test' and o.is_test) or (p_kind='real' and not o.is_test))
 and (p_from is null or o.created_at>=p_from)
 and (p_until is null or o.created_at<p_until)
 and (coalesce(trim(p_query),'')='' or exists (
  select 1 from (values(o.payment_code),(o.id::text),(o.customer_name),(o.customer_email),(o.customer_phone)) v(value)
  where strpos(public.admin_order_search_text(v.value), public.admin_order_search_text(trim(p_query)))>0
 ) or (p_query ~ '^[+0-9() .-]+$' and length(regexp_replace(p_query,'[^0-9]','','g'))>=3
  and strpos(regexp_replace(o.customer_phone,'[^0-9]','','g'),regexp_replace(p_query,'[^0-9]','','g'))>0));
$$;
revoke all on function public.admin_search_orders(text,text,text,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.admin_search_orders(text,text,text,text,timestamptz,timestamptz) to service_role;
create index if not exists orders_admin_created_id on public.orders(created_at desc,id desc);
notify pgrst, 'reload schema';
