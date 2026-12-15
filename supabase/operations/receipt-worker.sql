-- Run ONLY on the intended Supabase project, after the new migrations/functions.
-- First create these secrets in Supabase Vault (never commit their values):
-- sereine_receipt_worker_url = https://<project-ref>.supabase.co/functions/v1/receipt-mail
-- sereine_receipt_worker_secret = the same value as Edge Secret RECEIPT_WORKER_SECRET
-- No job is created if the required secrets are missing.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
 if not exists(select 1 from vault.decrypted_secrets where name='sereine_receipt_worker_url')
 or not exists(select 1 from vault.decrypted_secrets where name='sereine_receipt_worker_secret') then
  raise exception 'Configure the receipt worker URL and secret in Vault first';
 end if;
end $$;
select cron.schedule('sereine-receipt-email-retry','*/5 * * * *',$job$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='sereine_receipt_worker_url' limit 1),
  headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='sereine_receipt_worker_secret' limit 1)),
  body := '{}'::jsonb,
  timeout_milliseconds := 200000
 );
$job$);
-- Inspect only job status in cron.job_run_details and HTTP status in net._http_response.
-- To stop retries: select cron.unschedule('sereine-receipt-email-retry');
