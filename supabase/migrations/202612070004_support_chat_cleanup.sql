begin;

-- Hide resolved history in the customer's Help only. Admin retains the record.
alter table public.support_threads add column customer_archived_through bigint not null default 0;
create table public.support_customer_sessions (
 user_id uuid not null references public.support_threads(user_id) on delete cascade,
 session_id uuid not null,
 first_seen_at timestamptz not null default now(),
 primary key(user_id,session_id)
);
alter table public.support_customer_sessions enable row level security;
revoke all on public.support_customer_sessions from public,anon,authenticated;

create or replace function public.get_support_chat(p_customer_id uuid default null,p_before bigint default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 who uuid:=auth.uid();target uuid:=coalesce(p_customer_id,auth.uid());
 items jsonb;first_id bigint;unread bigint;cutoff bigint:=0;read_id bigint:=0;
 t support_threads%rowtype;login_id uuid;had_session boolean;new_session boolean;
 latest_id bigint;latest_author text;
begin
 if who is null then raise exception 'SIGN_IN_REQUIRED';end if;
 if p_customer_id is not null and not exists(select 1 from admin_users where user_id=who) then raise exception 'ADMIN_REQUIRED';end if;
 if p_customer_id is null then
  -- Shared with sends: a concurrent customer message cannot be hidden as resolved.
  select * into t from support_threads where user_id=who for update;
  if found then
   login_id:=nullif(auth.jwt()->>'session_id','')::uuid;
   if login_id is not null then
    select exists(select 1 from support_customer_sessions where user_id=who) into had_session;
    insert into support_customer_sessions(user_id,session_id) values(who,login_id)
     on conflict do nothing returning true into new_session;
    -- Baseline the first known session, including users already signed in at deployment.
    -- Reopening Help, token refresh and other known devices never clear history.
    if coalesce(new_session,false) and had_session then
     select id,author into latest_id,latest_author from support_messages where user_id=who order by id desc limit 1;
     if latest_author='admin' and t.customer_read_id>=latest_id then
      update support_threads set customer_archived_through=greatest(customer_archived_through,latest_id)
       where user_id=who returning * into t;
     end if;
    end if;
   end if;
   cutoff:=t.customer_archived_through;read_id:=t.customer_read_id;
  end if;
 else
  select admin_read_id into read_id from support_threads where user_id=target;
 end if;
 select coalesce(jsonb_agg(to_jsonb(m)-'actor_id'-'request_id' order by id),'[]'::jsonb),min(id) into items,first_id
 from(select * from support_messages where user_id=target and id>cutoff and (p_before is null or id<p_before) order by id desc limit 50)m;
 select count(*) into unread from support_messages m join support_threads st using(user_id)
 where m.user_id=target and m.id>cutoff and m.author=case when p_customer_id is null then 'admin' else 'customer' end
 and m.id>case when p_customer_id is null then st.customer_read_id else st.admin_read_id end;
 return jsonb_build_object('messages',items,
  'hasMore',exists(select 1 from support_messages where user_id=target and id>cutoff and id<first_id),
  'unread',unread,'archivedThrough',cutoff,'readThrough',coalesce(read_id,0));
end $$;

revoke all on function public.get_support_chat(uuid,bigint) from public,anon;
grant execute on function public.get_support_chat(uuid,bigint) to authenticated;
commit;
