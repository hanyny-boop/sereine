-- Run after 202609280001_init.sql and 202610120001_admin.sql.
-- Existing products and historical orders remain intact.
begin;
alter table public.products
 add column if not exists catalog_source text not null default 'legacy',
 add column if not exists source_group_id text,
 add column if not exists sku text,
 add column if not exists product_type text,
 add column if not exists type_label text,
 add column if not exists room text,
 add column if not exists compatible_rooms jsonb not null default '[]'::jsonb,
 add column if not exists mood_tags jsonb not null default '[]'::jsonb,
 add column if not exists style text,
 add column if not exists gallery jsonb not null default '[]'::jsonb,
 add column if not exists cutout_image text,
 add column if not exists price_status text not null default 'confirmed',
 add column if not exists purchase_enabled boolean not null default true;
create unique index if not exists products_source_group_unique on public.products(source_group_id) where source_group_id is not null;
create index if not exists products_catalog_filter on public.products(catalog_source,active,id);
create index if not exists products_room_type on public.products(room,product_type);
-- Public reads still use the existing active-products RLS policy.
-- No new browser write policy is added. Import writes use a server-only key.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sereine-media','sereine-media',true,52428800,array['image/jpeg','image/png','image/webp','image/avif','video/mp4'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
commit;
