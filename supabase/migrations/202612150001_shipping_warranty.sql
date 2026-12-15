begin;
alter table public.products
 add column package_g integer check(package_g between 1 and 1000000),
 add column package_cm_l integer check(package_cm_l between 1 and 1000),
 add column package_cm_w integer check(package_cm_w between 1 and 1000),
 add column package_cm_h integer check(package_cm_h between 1 and 1000),
 add constraint full_package check(num_nonnulls(package_g,package_cm_l,package_cm_w,package_cm_h) in (0,4));
-- Keep existing warranty tickets readable. Check new SKU-prefixed claims against the order.
create function public.check_warranty_piece() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.kind='warranty' and new.reason ~ '^#[0-9]+ ' and not exists(
   select 1 from order_items where order_id=new.order_id and product_id::text=substring(new.reason from '^#([0-9]+) ')
 ) then raise exception 'CHECK_REQUEST_DETAILS';end if;
 return new;
end $$;
create trigger warranty_piece before insert on public.after_sales_cases for each row execute function public.check_warranty_piece();
alter table public.care_policies
 add column return_days integer check(return_days between 1 and 36500),
 add column exchange_days integer check(exchange_days between 1 and 36500),
 add column warranty_days integer check(warranty_days between 1 and 36500);
create or replace function public.save_care_policies(p_revision integer,p_content jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare key text; current_revision integer;
begin
 if not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 select revision into current_revision from care_policies where id for update;
 if current_revision<>p_revision then raise exception 'CONFIG_CHANGED';end if;
 foreach key in array array['purchase','cancellation','returns','refunds','exchanges','warranty'] loop
  if jsonb_typeof(p_content->key) is distinct from 'string' or length(p_content->>key)>4000 then raise exception 'INVALID_POLICY';end if;
 end loop;
 update care_policies set
 return_days=case when p_content?'return_days' then (p_content->>'return_days')::integer else return_days end,
 exchange_days=case when p_content?'exchange_days' then (p_content->>'exchange_days')::integer else exchange_days end,
 warranty_days=case when p_content?'warranty_days' then (p_content->>'warranty_days')::integer else warranty_days end,
 purchase=p_content->>'purchase',cancellation=p_content->>'cancellation',returns=p_content->>'returns',refunds=p_content->>'refunds',exchanges=p_content->>'exchanges',warranty=p_content->>'warranty',revision=revision+1,updated_at=now() where id;
 insert into admin_activity(actor_id,action,target) values(auth.uid(),'save-care-policies','store');
end $$;
commit;
