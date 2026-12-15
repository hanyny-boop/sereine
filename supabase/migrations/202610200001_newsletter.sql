-- Store only consented newsletter subscriptions. No public reads or direct writes.
create table if not exists public.newsletter_subscribers (
  email text primary key,
  consented_at timestamptz not null default now(),
  constraint newsletter_email_valid check (
    length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  )
);
alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from anon, authenticated;
create or replace function public.subscribe_newsletter(subscriber_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare normalized text := lower(trim(subscriber_email));
begin
  if normalized is null or length(normalized) > 254
    or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Invalid email';
  end if;
  insert into public.newsletter_subscribers(email) values(normalized)
    on conflict(email) do nothing;
end;
$$;
revoke all on function public.subscribe_newsletter(text) from public;
grant execute on function public.subscribe_newsletter(text) to anon, authenticated;
