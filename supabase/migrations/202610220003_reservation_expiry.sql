begin;
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('sereine-expire-reservations','* * * * *','select public.expire_commerce_orders();');
commit;
