create table public.products (
 id bigint primary key, slug text unique not null, name text not null,
 category text not null, mood text not null, material text not null,
 price bigint not null check(price >= 0), image text not null,
 description text not null default '', colors jsonb not null default '[]'::jsonb, active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete set null,
 customer_name text not null, customer_phone text not null,
 customer_email text not null, delivery_address text not null,
 note text not null default '', total bigint not null check(total > 0),
 status text not null default 'pending' check(status in ('pending','paid','cancelled','failed')),
 payment_code text unique not null, payment_token uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now(), paid_at timestamptz
);
create table public.order_items (
 id bigint generated always as identity primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 product_id bigint not null references public.products(id),
 quantity integer not null check(quantity between 1 and 99),
 unit_price bigint not null check(unit_price >= 0)
);
create table public.payment_events (
 id text primary key, order_id uuid references public.orders(id),
 payload jsonb not null, created_at timestamptz not null default now()
);
create index on public.orders (user_id, created_at desc);
create index on public.order_items (order_id);
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payment_events enable row level security;
create policy "Active products public read" on public.products for select using (active);
create policy "Owner reads order" on public.orders for select to authenticated using (auth.uid() = user_id);
create policy "Owner reads order items" on public.order_items for select to authenticated using (exists(select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
-- Order creation and payment updates occur only in Edge Functions with the service-role secret.

insert into public.products (id,slug,name,category,mood,material,price,image,description,colors) values
(1,'linen-cloud-sofa','Linen Cloud Sofa','Living Room','Calm','Linen · Oak',24900000,'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=1400&q=88','A low, generous sofa with tactile linen and soft contours made for slow afternoons.','["Cream", "Beige", "Green"]'::jsonb),
(2,'linen-table-lamp','Linen Table Lamp','Lighting','Cozy','Linen · Ceramic',1690000,'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1200&q=88','A warm bedside lamp with a linen shade and ceramic base that softens the room at night.','["Cream", "Beige", "Brown"]'::jsonb),
(3,'quiet-oak-chair','Quiet Oak Chair','Seating','Minimal','Oak · Wool',4890000,'https://images.unsplash.com/photo-1598300056393-4aac492f4344?auto=format&fit=crop&w=1200&q=88','A sculptural oak chair with a soft woven seat and restrained proportions.','["Brown", "Grey", "Black"]'::jsonb),
(4,'soft-wool-rug','Soft Wool Rug','Textiles','Calm','Wool',3590000,'https://images.unsplash.com/photo-1600166898405-da9535204843?auto=format&fit=crop&w=1200&q=88','A dense hand-feel rug in an oat tone that visually quiets a living space.','["Cream", "Beige", "Grey"]'::jsonb),
(5,'atelier-side-table','Atelier Side Table','Tables','Warm','Walnut',3290000,'https://images.unsplash.com/photo-1532372320572-cda25653a694?auto=format&fit=crop&w=1200&q=88','A compact walnut table with softened edges for bedsides, books and evening tea.','["Brown", "Beige", "Black"]'::jsonb),
(6,'curve-floor-lamp','Curve Floor Lamp','Lighting','Romantic','Metal · Linen',4290000,'https://images.unsplash.com/photo-1543198126-a8ad8e47fb22?auto=format&fit=crop&w=1200&q=88','A slender arched lamp that creates pools of warm ambient light.','["Black", "Cream", "Grey"]'::jsonb),
(7,'botanical-print','Botanical Print No. 03','Wall Art','Minimal','Paper · Oak',1190000,'https://images.unsplash.com/photo-1549497538-303791108f95?auto=format&fit=crop&w=1200&q=88','An understated botanical print framed in pale oak for quiet walls.','["Cream", "Green", "Brown"]'::jsonb),
(8,'olive-cushion','Olive Linen Cushion','Textiles','Cozy','Washed linen',790000,'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1200&q=88','Washed linen in muted olive, designed to layer warmth without visual noise.','["Green", "Beige", "Cream"]'::jsonb)
on conflict (id) do update set name=excluded.name,price=excluded.price,image=excluded.image,description=excluded.description,colors=excluded.colors;
