begin;
-- Stock is private. No inferred quantities or manufacturer specifications are seeded.
create table public.inventory (
 product_id bigint primary key references public.products(id) on delete cascade,
 quantity integer check(quantity between 0 and 1000000), revision integer not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.inventory enable row level security;
insert into public.inventory(product_id) select id from public.products on conflict do nothing;
create table public.commerce_settings (
 id boolean primary key default true check(id),
 hcm_free boolean not null default true,
 pickup_enabled boolean not null default false, pickup_address text not null default '',
 cod_sandbox_enabled boolean not null default false,
 delivery_estimate text not null default '', contact_email text not null default '', contact_phone text not null default '',
 about_intro text not null default '', team_members jsonb not null default '[]', testimonials jsonb not null default '[]',
 revision integer not null default 0
);
insert into public.commerce_settings(id,team_members) values(true,'[{"name": "Quách Xuân Thu", "role": "Design direction", "bio": "A calm starting point: balanced proportions, useful pieces and a consistent visual language for the home.", "initials": "XT", "photo": "", "confirmed": false}, {"name": "Võ Phương Hồng Thảo", "role": "Colour & material design", "bio": "A tactile approach to interiors, bringing warm neutrals, natural textures and considered contrasts together.", "initials": "HT", "photo": "", "confirmed": false}, {"name": "Trần Thị Hằng Ny", "role": "Spatial & experience design", "bio": "Thoughtful spaces and intuitive ways to explore them, connecting the feeling of a room with everyday life.", "initials": "HN", "photo": "", "confirmed": false}, {"name": "Võ Thị Ánh Sáng", "role": "Lighting & styling", "bio": "An eye for atmosphere: soft light, quiet details and layered compositions that help a room feel welcoming.", "initials": "AS", "photo": "", "confirmed": false}, {"name": "Phạm Nông Ngọc Hà", "role": "Editorial & visual design", "bio": "Room stories, material studies and visual inspiration that make it easier to find a personal sense of home.", "initials": "NH", "photo": "", "confirmed": false}]');
alter table public.commerce_settings enable row level security;
create policy "Read commerce settings" on public.commerce_settings for select using(true);
create table public.store_promotions(id boolean primary key default true check(id), config jsonb not null, revision integer not null default 0);
alter table public.store_promotions enable row level security;
create policy "Read promotions" on public.store_promotions for select using(true);
insert into public.store_promotions(config) values('{"id":"refresh-your-space-2026-10","title":"Refresh your space","enabled":true,"percent":10,"startsAt":"2026-10-20T00:00:00+07:00","endsAt":"2026-11-03T00:00:00+07:00","timeZone":"Asia/Ho_Chi_Minh","productIds":[100092,100061,100027,100095,100017,100038,100108,100119,100051,100001,100018,100257]}');
create table public.journal_posts (
 slug text primary key check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), title text not null, label text not null default 'Journal',
 intro text not null default '', image text not null, image_alt text not null,
 paragraphs jsonb not null default '[]', published boolean not null default false,
 revision integer not null default 0, updated_at timestamptz not null default now()
);
alter table public.journal_posts enable row level security;
create policy "Published journal" on public.journal_posts for select using(published);
alter table public.products add column specifications_confirmed boolean not null default false;
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check(status in('pending','paid','cancelled','failed','expired'));
alter table public.orders add column commerce_version integer not null default 2,
 add column order_state text not null default 'legacy',
 add column shipping_method text not null default 'delivery',
 add column shipping_region text not null default '',
 add column if not exists shipping_fee bigint check(shipping_fee between 0 and 100000000),
 add column delivery_estimate text not null default '',
 add column payment_method text not null default 'sepay_sandbox',
 add column expires_at timestamptz,
 add column revision integer not null default 0,
 add column is_test boolean not null default true,
 add column request_fingerprint text,
 add column cancellation_requested boolean not null default false,
 add column refund_status text not null default 'not_required';
alter table public.orders alter column shipping_fee drop not null, alter column shipping_fee drop default;
alter table public.orders add constraint commerce_shipping_fee_valid check(shipping_fee between 0 and 100000000);
update public.orders set is_test=(payment_mode='sepay_sandbox');
create table public.stock_reservations (
 order_id uuid references public.orders(id) on delete cascade,
 product_id bigint references public.products(id), quantity integer not null check(quantity>0),
 state text not null check(state in('held','released','consumed')), expires_at timestamptz,
 primary key(order_id,product_id)
);
alter table public.stock_reservations enable row level security;
create index on public.stock_reservations(product_id) where state='held';
create index on public.orders(expires_at) where status='pending';
create table public.order_history (
 id bigint generated always as identity primary key, order_id uuid not null references public.orders(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null, event text not null, detail jsonb not null default '{}', created_at timestamptz not null default now()
);
alter table public.order_history enable row level security;
create policy "Owner reads timeline" on public.order_history for select to authenticated using(exists(select 1 from public.orders where id=order_id and user_id=auth.uid()));
create table public.order_requests (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 kind text not null check(kind in('address','cancel')), value text not null, status text not null default 'pending' check(status in('pending','approved','declined')),
 created_at timestamptz not null default now()
);
alter table public.order_requests enable row level security;
create policy "Owner reads requests" on public.order_requests for select to authenticated using(exists(select 1 from public.orders where id=order_id and user_id=auth.uid()));
create unique index on public.order_requests(order_id,kind) where status='pending';

create function public.catalog_availability() returns table(product_id bigint, availability text)
language sql stable security definer set search_path=public,pg_temp as $$
 select p.id,case when i.quantity is null then 'unconfirmed'
 when i.quantity-coalesce((select sum(r.quantity) from stock_reservations r where r.product_id=p.id and r.state='held' and (r.expires_at is null or r.expires_at>now())),0)>0 then 'available' else 'sold_out' end
 from products p left join inventory i on i.product_id=p.id where p.active
$$;
revoke all on function public.catalog_availability() from public,anon,authenticated;
grant execute on function public.catalog_availability() to anon,authenticated,service_role;

-- A shared transaction lock keeps stock reservations, admin adjustments and expiry atomic.
-- Small-store throughput is deliberately traded for simple, deterministic locking.
create function public.expire_commerce_orders() returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(20261022,1);
 with changed as(update orders set status='expired',order_state='expired',revision=revision+1
  where commerce_version=3 and status='pending' and expires_at<=now() and order_state in('awaiting_payment','awaiting_details','ready_for_review') returning id)
 insert into order_history(order_id,event) select id,'expired' from changed;
 get diagnostics n=row_count;
 update stock_reservations r set state='released' from orders o where r.order_id=o.id and r.state='held' and o.order_state in('expired','cancelled');
 return n;
end $$;

create function public.quote_checkout_v3(p_items jsonb,p_delivery jsonb,p_method text default 'sepay_sandbox',p_order uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; c jsonb; settings commerce_settings%rowtype; fee bigint; timing text; ln jsonb; inv inventory%rowtype;
 available integer; all_stock boolean:=true; availability jsonb:='[]'; o orders%rowtype; reason text;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into settings from commerce_settings where id;
 select config into c from store_promotions where id;
 q:=quote_cart_v2(p_items,c);
 if p_method is null or p_method not in('sepay_sandbox','cod_sandbox') or (p_method='cod_sandbox' and not settings.cod_sandbox_enabled) then raise exception 'PAYMENT_METHOD_UNAVAILABLE'; end if;
 if p_delivery->>'method'='pickup' then
  if not settings.pickup_enabled or length(settings.pickup_address)<12 then raise exception 'PICKUP_UNAVAILABLE';end if;
  fee:=0;timing:=settings.delivery_estimate;
 elsif p_delivery->>'method'='delivery' and p_delivery->>'region' in('hcm','domestic','international') then
  if p_delivery->>'region'='hcm' and settings.hcm_free then fee:=0;end if;
  timing:=settings.delivery_estimate;
 else raise exception 'DELIVERY_SELECTION_REQUIRED'; end if;
 if p_order is not null then
  select * into o from orders where id=p_order;
  fee:=o.shipping_fee;timing:=o.delivery_estimate;
 end if;
 for ln in select * from jsonb_array_elements(q->'lines') loop
  select * into inv from inventory where product_id=(ln->>'productId')::bigint for update;
  select inv.quantity-coalesce(sum(quantity),0) into available from stock_reservations
   where product_id=(ln->>'productId')::bigint and state='held' and (expires_at is null or expires_at>now()) and (p_order is null or order_id<>p_order);
  reason:=case when inv.quantity is null then 'unconfirmed' when available<(ln->>'quantity')::integer then 'insufficient' else 'available' end;
  all_stock:=all_stock and reason='available';
  availability:=availability||jsonb_build_array(jsonb_build_object('productId',ln->'productId','availability',reason));
 end loop;
 return q||jsonb_build_object('merchandiseTotal',q->'total','shippingFee',fee,'finalTotal',case when fee is null then null else (q->>'total')::bigint+fee end,
 'deliveryEstimate',coalesce(timing,''),'stockReady',all_stock,'availability',availability,'readyToPay',all_stock and fee is not null,
 'fingerprint',q->>'fingerprint'||'|shipping:'||coalesce(fee::text,'pending')||':'||coalesce(p_delivery->>'region','')||':'||coalesce(p_delivery->>'method','')||'|method:'||p_method||'|stock:'||all_stock::text);
end $$;

create function public.reserve_commerce_order(p_id uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; ln record; available integer; qty integer;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id for update;
 for ln in select product_id,quantity from order_items where order_id=p_id order by product_id loop
  select quantity into qty from inventory where product_id=ln.product_id for update;
  select qty-coalesce(sum(r.quantity),0) into available from stock_reservations r where r.product_id=ln.product_id and r.order_id<>p_id and r.state='held' and (r.expires_at is null or r.expires_at>now());
  if qty is null or available<ln.quantity then raise exception 'STOCK_CHANGED';end if;
  insert into stock_reservations values(p_id,ln.product_id,ln.quantity,'held',o.expires_at)
   on conflict(order_id,product_id) do update set quantity=excluded.quantity,state='held',expires_at=excluded.expires_at;
 end loop;
end $$;
create function public.commerce_order_result(p_id uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('orderId',id,'token',payment_token,'code',payment_code,'total',total,'before',subtotal_before_discounts,'savings',promotion_savings,
 'shippingFee',shipping_fee,'orderState',order_state,'paymentMode',payment_mode,'paymentMethod',payment_method,'expiresAt',expires_at,'revision',revision,'isTest',is_test) from orders where id=p_id
$$;
create function public.create_order_v3(p_user_id uuid,p_customer jsonb,p_items jsonb,p_delivery jsonb,p_method text,p_expected text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare q jsonb; o orders%rowtype; item jsonb; digest text; expiry timestamptz; ready boolean; c jsonb;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 digest:=md5(jsonb_build_object('customer',p_customer,'items',p_items,'delivery',p_delivery,'method',p_method)::text);
 select * into o from orders where checkout_request_id=p_request_id;
 if found then
  if o.user_id<>p_user_id or o.request_fingerprint<>digest then raise exception 'REQUEST_CONFLICT';end if;
  return commerce_order_result(o.id);
 end if;
 if (select count(*) from orders where user_id=p_user_id and commerce_version=3 and status='pending' and created_at>now()-interval '1 day')>=10 then raise exception 'TOO_MANY_OPEN_ORDERS';end if;
 q:=quote_checkout_v3(p_items,p_delivery,p_method);
 if q->>'fingerprint' is distinct from p_expected then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
 if exists(select 1 from jsonb_array_elements(q->'availability') a where a->>'availability'='insufficient') then raise exception 'STOCK_CHANGED';end if;
 ready:=(q->>'readyToPay')::boolean;
 expiry:=case when ready then now()+interval '30 minutes' else now()+interval '7 days' end;
 select config into c from store_promotions where id;
 if ready and (q->>'savings')::bigint>0 then expiry:=least(expiry,(c->>'endsAt')::timestamptz);end if;
 insert into orders(user_id,customer_name,customer_phone,customer_email,delivery_address,note,total,payment_code,subtotal_before_discounts,promotion_savings,promotion_id,checkout_request_id,payment_mode,commerce_version,order_state,shipping_method,shipping_region,shipping_fee,delivery_estimate,payment_method,expires_at,request_fingerprint)
 values(p_user_id,trim(p_customer->>'name'),trim(p_customer->>'phone'),trim(p_customer->>'email'),trim(p_customer->>'address'),left(coalesce(p_customer->>'note',''),1000),
 coalesce((q->>'finalTotal')::bigint,(q->>'total')::bigint),'SR'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),(q->>'before')::bigint,(q->>'savings')::bigint,c->>'id',p_request_id,'sepay_sandbox',3,
 case when not ready then 'awaiting_details' when p_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,p_delivery->>'method',p_delivery->>'region',(q->>'shippingFee')::bigint,q->>'deliveryEstimate',p_method,
 case when ready and p_method='cod_sandbox' then null else expiry end,digest) returning * into o;
 for item in select * from jsonb_array_elements(q->'lines') loop
  insert into order_items(order_id,product_id,quantity,unit_price,original_unit_price,promotion_savings,promotion_id) values(o.id,(item->>'productId')::bigint,(item->>'quantity')::integer,(item->>'price')::bigint,(item->>'base')::bigint,(item->>'saving')::bigint,item->>'promotionId');
 end loop;
 if ready then perform reserve_commerce_order(o.id);end if;
 insert into order_history(order_id,actor_id,event,detail) values(o.id,p_user_id,'order_created',jsonb_build_object('state',o.order_state,'shippingFee',o.shipping_fee,'isTest',true));
 return commerce_order_result(o.id);
end $$;

create function public.customer_order_action(p_actor uuid,p_id uuid,p_action text,p_record jsonb default '{}') returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; q jsonb; items jsonb; ln jsonb; c jsonb; expiry timestamptz;
begin
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 select * into o from orders where id=p_id and user_id=p_actor for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 if p_action='read' then return commerce_order_result(o.id);end if;
 if o.commerce_version<>3 then raise exception 'LEGACY_ORDER_CONTACT_STORE';end if;
 if p_action='accept' and o.order_state in('awaiting_payment','confirmed') then return commerce_order_result(o.id);end if;
 if (p_record->>'revision')::integer is distinct from o.revision then raise exception 'ORDER_CHANGED';end if;
 if o.order_state in('cancelled','expired','payment_review') or o.fulfillment_status in('shipped','delivered') then raise exception 'ORDER_LOCKED';end if;
 if p_action in('review','accept') then
  if o.order_state<>'ready_for_review' then raise exception 'ORDER_NOT_READY';end if;
  select jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity) order by product_id) into items from order_items where order_id=p_id;
  q:=quote_checkout_v3(items,jsonb_build_object('method',o.shipping_method,'region',o.shipping_region),o.payment_method,o.id);
  if p_action='review' then return jsonb_build_object('quote',q,'revision',o.revision);end if;
  if q->>'fingerprint' is distinct from p_record->>'fingerprint' then return jsonb_build_object('code','PRICE_CHANGED','quote',q);end if;
  if not (q->>'readyToPay')::boolean then raise exception 'STOCK_CHANGED';end if;
  select config into c from store_promotions where id;expiry:=now()+interval '30 minutes';
  if (q->>'savings')::bigint>0 then expiry:=least(expiry,(c->>'endsAt')::timestamptz);end if;
  for ln in select * from jsonb_array_elements(q->'lines') loop
   update order_items set unit_price=(ln->>'price')::bigint,original_unit_price=(ln->>'base')::bigint,promotion_savings=(ln->>'saving')::bigint,promotion_id=ln->>'promotionId' where order_id=p_id and product_id=(ln->>'productId')::bigint;
  end loop;
  update orders set total=(q->>'finalTotal')::bigint,subtotal_before_discounts=(q->>'before')::bigint,promotion_savings=(q->>'savings')::bigint,
   order_state=case when payment_method='cod_sandbox' then 'confirmed' else 'awaiting_payment' end,expires_at=case when payment_method='cod_sandbox' then null else expiry end,revision=revision+1 where id=p_id;
  perform reserve_commerce_order(p_id);
 elsif p_action='cancel' then
  if length(trim(coalesce(p_record->>'reason','')))<3 then raise exception 'REASON_REQUIRED';end if;
  if o.status='pending' and o.fulfillment_status in('unconfirmed','on_hold') then
   update orders set status='cancelled',order_state='cancelled',revision=revision+1 where id=p_id;
   update stock_reservations set state='released' where order_id=p_id and state='held';
  else
   insert into order_requests(order_id,kind,value) values(p_id,'cancel',left(p_record->>'reason',500)) on conflict do nothing;
   update orders set cancellation_requested=true,revision=revision+1 where id=p_id;
  end if;
 elsif p_action='address' then
  if length(trim(coalesce(p_record->>'address',''))) not between 12 and 300 then raise exception 'ADDRESS_REQUIRED';end if;
  insert into order_requests(order_id,kind,value) values(p_id,'address',trim(p_record->>'address')) on conflict do nothing;
  update orders set revision=revision+1 where id=p_id;
 else raise exception 'INVALID_ACTION';end if;
 insert into order_history(order_id,actor_id,event,detail) values(p_id,p_actor,'customer_'||p_action,p_record-'fingerprint');
 return commerce_order_result(p_id);
end $$;

create function public.admin_commerce_action(p_actor uuid,p_action text,p_record jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype; inv inventory%rowtype; held integer; qty integer; r order_requests%rowtype; c jsonb; v integer; q jsonb; items jsonb;
begin
 if not exists(select 1 from admin_users where user_id=p_actor) then raise exception 'ADMIN_REQUIRED';end if;
 perform pg_advisory_xact_lock(20261022,1);perform expire_commerce_orders();
 if p_action='inventory' then
  insert into inventory(product_id) values((p_record->>'id')::bigint) on conflict do nothing;
  select * into inv from inventory where product_id=(p_record->>'id')::bigint for update;
  if inv.revision is distinct from (p_record->>'revision')::integer then raise exception 'INVENTORY_CHANGED';end if;
  qty:=(p_record->>'quantity')::integer;
  select coalesce(sum(quantity),0) into held from stock_reservations where product_id=inv.product_id and state='held' and (expires_at is null or expires_at>now());
  if (qty is null and held>0) or qty<held then raise exception 'BELOW_RESERVED_STOCK';end if;
  update inventory set quantity=qty,revision=revision+1,updated_at=now() where product_id=inv.product_id;
 elsif p_action='promotion' then
  c:=p_record->'config';
  if c is null or not(c ?& array['id','title','enabled','percent','startsAt','endsAt','productIds']) or (c->>'percent')::integer<>10 or jsonb_typeof(c->'productIds')<>'array' or (c->>'startsAt')::timestamptz>=(c->>'endsAt')::timestamptz or length(c->>'id') not between 1 and 100 then raise exception 'INVALID_PROMOTION';end if;
  if exists(select 1 from jsonb_array_elements_text(c->'productIds') x where not exists(select 1 from products where id=x::bigint)) then raise exception 'INVALID_PRODUCT';end if;
  update store_promotions set config=c,revision=revision+1 where id and revision=(p_record->>'revision')::integer;
  if not found then raise exception 'CONFIG_CHANGED';end if;
 elsif p_action='settings' then
  if jsonb_typeof(coalesce(p_record->'testimonials','[]'))<>'array' or jsonb_array_length(coalesce(p_record->'testimonials','[]'))>20 then raise exception 'INVALID_CONTENT';end if;
  if exists(select 1 from jsonb_array_elements(coalesce(p_record->'testimonials','[]')) t where coalesce(length(t->>'name'),0) not between 1 and 100 or coalesce(length(t->>'quote'),0) not between 1 and 1200 or coalesce((t->>'verified')::boolean,false)=false) then raise exception 'VERIFIED_REVIEWS_ONLY';end if;
  if jsonb_typeof(coalesce(p_record->'team_members','[]'))<>'array' or jsonb_array_length(coalesce(p_record->'team_members','[]'))>20 then raise exception 'INVALID_CONTENT';end if;
  if exists(select 1 from jsonb_array_elements(coalesce(p_record->'team_members','[]')) t where coalesce(length(trim(t->>'name')),0) not between 1 and 100 or coalesce(length(t->>'role'),0) not between 1 and 120 or coalesce(length(t->>'bio'),0) not between 1 and 700 or (coalesce(t->>'photo','')<>'' and (t->>'photo' !~ '^https://[^[:space:]]+$' or length(t->>'photo')>2000))) then raise exception 'INVALID_CONTENT';end if;
  if coalesce((p_record->>'pickup_enabled')::boolean,false) and length(trim(p_record->>'pickup_address'))<12 then raise exception 'PICKUP_ADDRESS_REQUIRED';end if;
  update commerce_settings set pickup_enabled=(p_record->>'pickup_enabled')::boolean,pickup_address=left(trim(p_record->>'pickup_address'),300),
   cod_sandbox_enabled=(p_record->>'cod_sandbox_enabled')::boolean,delivery_estimate=left(p_record->>'delivery_estimate',300),contact_email=left(p_record->>'contact_email',254),contact_phone=left(p_record->>'contact_phone',50),about_intro=left(coalesce(p_record->>'about_intro',''),3000),testimonials=coalesce(p_record->'testimonials','[]'),team_members=coalesce(p_record->'team_members','[]'),revision=revision+1
   where id and revision=(p_record->>'revision')::integer;
  if not found then raise exception 'CONFIG_CHANGED';end if;
 else
  select * into o from orders where id=(p_record->>'id')::uuid for update;
  if not found then raise exception 'ORDER_NOT_FOUND';end if;
  if o.revision is distinct from (p_record->>'revision')::integer then raise exception 'ORDER_CHANGED';end if;
  if o.order_state in('cancelled','expired') then raise exception 'ORDER_LOCKED';end if;
  if p_action='prepare-order' then
   if o.commerce_version<>3 or o.order_state not in('awaiting_details','ready_for_review') then raise exception 'ORDER_LOCKED';end if;
   select jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity)) into items from order_items where order_id=o.id;
   q:=quote_checkout_v3(items,jsonb_build_object('method',o.shipping_method,'region',o.shipping_region),o.payment_method,o.id);
   if not (q->>'stockReady')::boolean then raise exception 'STOCK_CHANGED';end if;
   if p_record->>'shipping_fee' is null then raise exception 'SHIPPING_FEE_REQUIRED';end if;
   if o.shipping_region='hcm' and (p_record->>'shipping_fee')::bigint<>0 then raise exception 'HCM_DELIVERY_IS_FREE';end if;
   if o.shipping_region<>'hcm' and o.shipping_method='delivery' and length(trim(coalesce(p_record->>'shipping_carrier','')))<2 then raise exception 'CARRIER_REQUIRED';end if;
   update orders set shipping_fee=(p_record->>'shipping_fee')::bigint,shipping_carrier=left(p_record->>'shipping_carrier',100),delivery_estimate=left(coalesce(p_record->>'delivery_estimate',''),300),
    total=subtotal_before_discounts-promotion_savings+(p_record->>'shipping_fee')::bigint,order_state='ready_for_review',revision=revision+1 where id=o.id;
  elsif p_action='resolve-request' then
   select * into r from order_requests where id=(p_record->>'request_id')::uuid and order_id=o.id and status='pending' for update;
   if not found then raise exception 'REQUEST_NOT_FOUND';end if;
   if p_record->>'decision' not in('approved','declined') then raise exception 'INVALID_ACTION';end if;
   if p_record->>'decision'='approved' then
    if o.fulfillment_status in('shipped','delivered') then raise exception 'ORDER_LOCKED';end if;
    if r.kind='address' then
     if coalesce((p_record->>'same_delivery_fee_confirmed')::boolean,false)=false then raise exception 'CONFIRM_DELIVERY_FEE_UNCHANGED';end if;
     update orders set delivery_address=r.value where id=o.id;
    else
     update orders set order_state='cancelled',status=case when status='paid' then status else 'cancelled' end,refund_status=case when status='paid' and not is_test then 'pending' else 'not_required' end,cancellation_requested=false where id=o.id;
     update stock_reservations set state='released' where order_id=o.id and state='held';
    end if;
   end if;
   update order_requests set status=p_record->>'decision' where id=r.id;
   update orders set revision=revision+1,cancellation_requested=case when r.kind='cancel' then false else cancellation_requested end where id=o.id;
  elsif p_action='delivery' then
   if p_record->>'fulfillment_status' not in('unconfirmed','processing','shipped','delivered','on_hold') then raise exception 'INVALID_ACTION';end if;
   if p_record->>'fulfillment_status' in('processing','shipped','delivered') and o.status<>'paid' and not(o.payment_method='cod_sandbox' and o.order_state='confirmed') then raise exception 'PAYMENT_REQUIRED';end if;
   if o.fulfillment_status='delivered' and p_record->>'fulfillment_status'<>'delivered' then raise exception 'ORDER_LOCKED';end if;
   if p_record->>'fulfillment_status'='shipped' and o.fulfillment_status not in('processing','shipped','on_hold') then raise exception 'CONFIRM_BEFORE_SHIPPING';end if;
   if p_record->>'fulfillment_status'='delivered' and o.fulfillment_status not in('shipped','delivered') then raise exception 'SHIP_BEFORE_DELIVERY';end if;
   update orders set fulfillment_status=p_record->>'fulfillment_status',shipping_carrier=left(p_record->>'shipping_carrier',100),tracking_number=left(p_record->>'tracking_number',100),revision=revision+1 where id=o.id;
   if p_record->>'fulfillment_status'='delivered' and o.is_test then update stock_reservations set state='released' where order_id=o.id and state='held';end if;
  elsif p_action='cod-collected' then
   if not(o.is_test and o.payment_method='cod_sandbox' and o.fulfillment_status='delivered' and o.order_state='confirmed') then raise exception 'COD_NOT_READY';end if;
   update orders set status='paid',paid_at=now(),revision=revision+1 where id=o.id;
  else raise exception 'INVALID_ACTION';end if;
  insert into order_history(order_id,actor_id,event,detail) values(o.id,p_actor,'admin_'||p_action,p_record);
 end if;
 insert into admin_activity(actor_id,action,target) values(p_actor,'commerce_'||p_action,coalesce(p_record->>'id','settings'));
 return jsonb_build_object('saved',true);
end $$;

create function public.commerce_payment_transition() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.commerce_version<>3 or old.status=new.status then return new;end if;
 perform pg_advisory_xact_lock(20261022,1);
 if new.status='paid' then
  if old.order_state in('cancelled','expired') or (old.expires_at is not null and old.expires_at<=now()) then
   new.order_state:='payment_review';new.fulfillment_status:='on_hold';
  elsif old.order_state not in('awaiting_payment','confirmed') then raise exception 'ORDER_NOT_PAYABLE';
  else new.order_state:='confirmed';end if;
  new.expires_at:=null;
  -- Sandbox payments never consume real physical inventory.
  if new.is_test then update stock_reservations set state='released' where order_id=new.id and state='held';end if;
 elsif new.status in('cancelled','failed','expired') then
  new.order_state:=case when new.status='expired' then 'expired' else 'cancelled' end;
  update stock_reservations set state='released' where order_id=new.id and state='held';
 end if;
 insert into order_history(order_id,event,detail) values(new.id,'payment_'||new.status,jsonb_build_object('isTest',new.is_test));
 return new;
end $$;
create trigger commerce_payment_transition before update of status on public.orders for each row execute function public.commerce_payment_transition();

create function public.settle_sandbox_order(p_id uuid,p_total bigint,p_event text,p_state text,p_payload jsonb) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare o orders%rowtype;
begin
 perform pg_advisory_xact_lock(20261022,1);
 select * into o from orders where id=p_id for update;
 if not found or o.payment_mode<>'sepay_sandbox' or o.total<>p_total then raise exception 'PAYMENT_MISMATCH';end if;
 if p_state not in('paid','cancelled') then raise exception 'INVALID_PAYMENT_STATE';end if;
 insert into payment_events(id,order_id,payload) values(p_event,p_id,p_payload) on conflict do nothing;
 if o.status='pending' or (p_state='paid' and o.status in('expired','cancelled','failed')) then update orders set status=p_state,paid_at=case when p_state='paid' then now() else paid_at end where id=p_id;end if;
 return (select status from orders where id=p_id);
end $$;
revoke all on function public.settle_sandbox_order(uuid,bigint,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.settle_sandbox_order(uuid,bigint,text,text,jsonb) to service_role;
-- All state-changing functions are callable only by trusted server code.
revoke all on function public.expire_commerce_orders(), public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid),public.commerce_order_result(uuid),
 public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid),public.customer_order_action(uuid,uuid,text,jsonb),public.admin_commerce_action(uuid,text,jsonb),public.commerce_payment_transition() from public,anon,authenticated;
grant execute on function public.expire_commerce_orders(), public.quote_checkout_v3(jsonb,jsonb,text,uuid), public.reserve_commerce_order(uuid),public.commerce_order_result(uuid),
 public.create_order_v3(uuid,jsonb,jsonb,jsonb,text,text,uuid),public.customer_order_action(uuid,uuid,text,jsonb),public.admin_commerce_action(uuid,text,jsonb) to service_role;
-- Disable legacy checkout RPC for the deployed edge; prevents bypassing stock enforcement.
revoke execute on function public.create_order_v2(uuid,jsonb,jsonb,jsonb,text,text,uuid) from service_role;
commit;
