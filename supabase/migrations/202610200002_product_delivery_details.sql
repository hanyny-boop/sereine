-- Optional confirmed information; existing product data remains unchanged.
alter table public.products add column if not exists dimensions text;
alter table public.products add column if not exists delivery_estimate text;
alter table public.orders add column if not exists fulfillment_status text not null default 'unconfirmed'
  check(fulfillment_status in ('unconfirmed','processing','shipped','delivered','on_hold'));
alter table public.orders add column if not exists shipping_carrier text;
alter table public.orders add column if not exists tracking_number text;
-- Existing RLS remains in force. Only the admin Edge Function writes delivery status.
