-- Restore Add to cart for the imported Sereine catalogue at its existing prices.
-- Run once in the SQL Editor of the same project used by .env.local.
-- Only the original catalogue-only state is changed; manually hidden products
-- and products disabled after price confirmation keep their current state.
begin;

update public.products
set price_status = 'confirmed',
    purchase_enabled = true
where catalog_source = 'moods-2026'
  and id between 100001 and 100621
  and source_group_id is not null
  and active = true
  and price > 0
  and price_status = 'indicative'
  and purchase_enabled = false;

commit;

select count(*) as catalogue_products,
       count(*) filter (
         where active = true and price > 0
           and price_status = 'confirmed' and purchase_enabled = true
       ) as products_available_to_buy
from public.products
where catalog_source = 'moods-2026';
