begin;
grant select on public.admin_users to authenticated;
-- Persist checkout origin so a direct purchase never removes existing bag items.
alter table public.orders add column checkout_source text not null default 'cart' check(checkout_source in('cart','buy_now'));
alter function public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) rename to create_order_v3_before_quick_buy;
create function public.create_order_v3(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; origin text:=coalesce(p_customer->>'checkout_source','cart');
begin
 if origin not in('cart','buy_now') then raise exception 'INVALID_CHECKOUT_SOURCE';end if;
 result:=create_order_v3_before_quick_buy(p_user_id,p_customer,p_items,p_delivery,p_method,p_expected,p_request_id);
 if result ? 'orderId' then update orders set checkout_source=origin where id=(result->>'orderId')::uuid and user_id=p_user_id;end if;
 return result||jsonb_build_object('checkoutSource',origin);
end $$;
revoke all on function public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid) to service_role;

create table public.care_policies (
 id boolean primary key default true check(id), revision integer not null default 0,
 purchase text not null default '', cancellation text not null default '', returns text not null default '',
 refunds text not null default '', exchanges text not null default '', warranty text not null default '',
 updated_at timestamptz not null default now()
);
insert into public.care_policies(id) values(true);
alter table public.care_policies enable row level security;
create policy "Published care information" on public.care_policies for select using(true);
revoke insert,update,delete on public.care_policies from anon,authenticated;
grant select on public.care_policies to anon,authenticated;

create table public.after_sales_cases (
 id uuid primary key, order_id uuid not null references public.orders(id), user_id uuid not null references auth.users(id),
 kind text not null check(kind in('return','refund','exchange','warranty')),
 status text not null default 'requested' check(status in('requested','reviewing','approved','awaiting_return','received','refund_processing','refunded','exchange_processing','exchanged','resolved','declined','withdrawn')),
 reason text not null check(length(reason) between 10 and 3000), reply text not null default '',
 refund_amount bigint not null default 0 check(refund_amount>=0), reference text not null default '',
 policy_revision integer not null, is_test boolean not null,
 revision integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index after_sales_one_open_order on public.after_sales_cases(order_id) where status not in('refunded','exchanged','resolved','declined','withdrawn');
create table public.after_sales_events (
 id bigint generated always as identity primary key, case_id uuid not null references public.after_sales_cases(id),
 status text not null, message text not null default '', created_at timestamptz not null default now()
);
alter table public.after_sales_cases enable row level security;
alter table public.after_sales_events enable row level security;
create policy "Own after sales cases" on public.after_sales_cases for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "Own after sales history" on public.after_sales_events for select to authenticated using(exists(select 1 from public.after_sales_cases c where c.id=case_id and (c.user_id=auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()))));
revoke insert,update,delete on public.after_sales_cases,public.after_sales_events from anon,authenticated;
grant select on public.after_sales_cases,public.after_sales_events to authenticated;

create function public.request_after_sales(p_id uuid,p_order uuid,p_kind text,p_reason text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid:=auth.uid(); o orders%rowtype; c after_sales_cases%rowtype; rev integer;
begin
 if who is null then raise exception 'SIGN_IN_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,71));
 select * into o from orders where id=p_order and user_id=who for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 select * into c from after_sales_cases where id=p_id;
 if found then
  if c.user_id<>who or c.order_id<>p_order or c.kind<>p_kind or c.reason<>trim(p_reason) then raise exception 'REQUEST_CONFLICT';end if;
  return c.id;
 end if;
 if p_kind not in('return','refund','exchange','warranty') or length(trim(p_reason)) not between 10 and 3000 then raise exception 'CHECK_REQUEST_DETAILS';end if;
 if p_kind='refund' then
  if o.status<>'paid' or (o.fulfillment_status<>'delivered' and o.order_state<>'cancelled') or o.order_state='payment_review' or o.refund_status='refunded' then raise exception 'ORDER_NOT_ELIGIBLE';end if;
 elsif o.fulfillment_status<>'delivered' or o.order_state in('cancelled','expired','payment_review') then raise exception 'DELIVERY_REQUIRED';
 end if;
 if exists(select 1 from after_sales_cases where order_id=p_order and status not in('refunded','exchanged','resolved','declined','withdrawn')) then raise exception 'REQUEST_ALREADY_OPEN';end if;
 if (select count(*) from after_sales_cases where user_id=who and created_at>now()-interval '1 day')>=5 then raise exception 'REQUEST_LIMIT';end if;
 select revision into rev from care_policies where id;
 insert into after_sales_cases(id,order_id,user_id,kind,reason,policy_revision,is_test) values(p_id,p_order,who,p_kind,trim(p_reason),rev,o.is_test);
 insert into after_sales_events(case_id,status,message) values(p_id,'requested','Request received. The store will review eligibility before approval.');
 insert into order_history(order_id,actor_id,event,detail) values(p_order,who,'after_sales_requested',jsonb_build_object('caseId',p_id,'kind',p_kind));
 return p_id;
end $$;

create function public.withdraw_after_sales(p_id uuid,p_revision integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c after_sales_cases%rowtype;
begin
 select * into c from after_sales_cases where id=p_id and user_id=auth.uid() for update;
 if not found then raise exception 'REQUEST_NOT_FOUND';end if;
 if c.revision<>p_revision then raise exception 'REQUEST_CHANGED';end if;
 if c.status not in('requested','reviewing') then raise exception 'REQUEST_LOCKED';end if;
 update after_sales_cases set status='withdrawn',revision=revision+1,updated_at=now() where id=p_id;
 insert into after_sales_events(case_id,status,message) values(p_id,'withdrawn','Withdrawn by customer.');
 insert into order_history(order_id,actor_id,event,detail) values(c.order_id,auth.uid(),'after_sales_withdrawn',jsonb_build_object('caseId',p_id));
end $$;

create function public.admin_after_sales(p_id uuid,p_revision integer,p_status text,p_reply text,p_amount bigint default 0,p_reference text default '',p_confirmed boolean default false) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare c after_sales_cases%rowtype; o orders%rowtype; allowed text[]; refunded bigint;
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 -- Order lock comes first in all refund paths, preventing concurrent over-refunds.
 select * into o from orders where id=(select order_id from after_sales_cases where id=p_id) for update;
 select * into c from after_sales_cases where id=p_id for update;
 if not found then raise exception 'REQUEST_NOT_FOUND';end if;
 if c.revision<>p_revision then raise exception 'REQUEST_CHANGED';end if;
 allowed:=case c.status
 when 'requested' then array['reviewing','declined']
 when 'reviewing' then array['approved','declined']
 when 'approved' then case c.kind when 'refund' then array['refund_processing','declined'] when 'warranty' then array['awaiting_return','resolved','declined'] else array['awaiting_return','declined'] end
 when 'awaiting_return' then array['received','declined']
 when 'received' then case c.kind when 'return' then array['refund_processing','resolved','declined'] when 'exchange' then array['exchange_processing','declined'] else array['resolved','declined'] end
 when 'refund_processing' then array['refunded','declined']
 when 'exchange_processing' then array['exchanged'] else array[]::text[] end;
 if p_status is null or not (p_status=any(allowed)) then raise exception 'INVALID_CASE_TRANSITION';end if;
 if p_reply is null or length(trim(p_reply)) not between 3 and 3000 then raise exception 'REPLY_REQUIRED';end if;
 if p_status in('refund_processing','refunded') then
  if c.kind not in('return','refund') or o.status<>'paid' or o.refund_status='refunded' then raise exception 'REFUND_NOT_AVAILABLE';end if;
  select coalesce(sum(refund_amount),0) into refunded from after_sales_cases where order_id=o.id and status='refunded' and id<>p_id;
  if p_amount is null or p_amount<=0 or p_amount>o.total-refunded then raise exception 'REFUND_AMOUNT_INVALID';end if;
  if p_status='refunded' and (not coalesce(p_confirmed,false) or length(trim(coalesce(p_reference,''))) not between 3 and 120) then raise exception 'REFUND_CONFIRMATION_REQUIRED';end if;
 end if;
 if p_status in('exchanged','resolved') and (not coalesce(p_confirmed,false) or length(trim(coalesce(p_reference,''))) not between 3 and 120) then raise exception 'COMPLETION_CONFIRMATION_REQUIRED';end if;
 update after_sales_cases set status=p_status,reply=trim(p_reply),refund_amount=case when p_status in('refund_processing','refunded') then p_amount else refund_amount end,reference=left(trim(coalesce(p_reference,'')),120),revision=revision+1,updated_at=now() where id=p_id;
 if p_status='refund_processing' and not o.is_test then update orders set refund_status='pending',revision=revision+1 where id=o.id;end if;
 if p_status='refunded' and not o.is_test then update orders set refund_status=case when refunded+p_amount=total then 'refunded' else 'partial' end,revision=revision+1 where id=o.id;end if;
 insert into after_sales_events(case_id,status,message) values(p_id,p_status,trim(p_reply));
 insert into order_history(order_id,actor_id,event,detail) values(o.id,auth.uid(),'after_sales_updated',jsonb_build_object('caseId',p_id,'status',p_status,'amount',p_amount,'isTest',o.is_test));
 insert into admin_activity(actor_id,action,target) values(auth.uid(),'after-sales-'||p_status,p_id::text);
end $$;

create function public.save_care_policies(p_revision integer,p_content jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare key text; current_revision integer;
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 select revision into current_revision from care_policies where id for update;
 if current_revision<>p_revision then raise exception 'CONFIG_CHANGED';end if;
 foreach key in array array['purchase','cancellation','returns','refunds','exchanges','warranty'] loop
  if jsonb_typeof(p_content->key) is distinct from 'string' or length(p_content->>key)>4000 then raise exception 'INVALID_POLICY';end if;
 end loop;
 update care_policies set purchase=p_content->>'purchase',cancellation=p_content->>'cancellation',returns=p_content->>'returns',refunds=p_content->>'refunds',exchanges=p_content->>'exchanges',warranty=p_content->>'warranty',revision=revision+1,updated_at=now() where id;
 insert into admin_activity(actor_id,action,target) values(auth.uid(),'save-care-policies','store');
end $$;

-- One calendar month, in Vietnam time, retaining the existing selected products and 10% rate.
create function public.start_monthly_promotion(p_revision integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare c store_promotions%rowtype; starts timestamptz:=now(); ends timestamptz;
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 select * into c from store_promotions where id for update;
 if c.revision<>p_revision then raise exception 'CONFIG_CHANGED';end if;
 if jsonb_array_length(c.config->'productIds')=0 then raise exception 'INVALID_PROMOTION';end if;
 ends:=((starts at time zone 'Asia/Ho_Chi_Minh')+interval '1 month') at time zone 'Asia/Ho_Chi_Minh';
 c.config:=c.config||jsonb_build_object('id','sereine-month-'||to_char(starts at time zone 'Asia/Ho_Chi_Minh','YYYYMMDDHH24MISS'),'enabled',true,'percent',10,'startsAt',starts,'endsAt',ends,'timeZone','Asia/Ho_Chi_Minh');
 update store_promotions set config=c.config,revision=revision+1 where id;
 insert into admin_activity(actor_id,action,target) values(auth.uid(),'start-monthly-promotion','store');
 return c.config;
end $$;
revoke all on function public.request_after_sales(uuid,uuid,text,text),public.withdraw_after_sales(uuid,integer),public.admin_after_sales(uuid,integer,text,text,bigint,text,boolean),public.save_care_policies(integer,jsonb),public.start_monthly_promotion(integer) from public,anon;
grant execute on function public.request_after_sales(uuid,uuid,text,text),public.withdraw_after_sales(uuid,integer),public.admin_after_sales(uuid,integer,text,text,bigint,text,boolean),public.save_care_policies(integer,jsonb),public.start_monthly_promotion(integer) to authenticated;
alter table public.customer_messages drop constraint customer_messages_topic_check;
alter table public.customer_messages add constraint customer_messages_topic_check check(topic in('order','product','privacy','feedback','other','warranty','returns','refunds','exchange'));
commit;
