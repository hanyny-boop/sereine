create table public.admin_users(user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admin_users enable row level security;
create policy "Own admin membership" on public.admin_users for select to authenticated using(user_id=auth.uid());
create table public.admin_activity(id bigint generated always as identity primary key, actor_id uuid references auth.users(id) on delete set null, action text not null, target text, created_at timestamptz not null default now());
alter table public.admin_activity enable row level security;
-- No browser writes: only the authenticated admin Edge Function uses service-role access.
