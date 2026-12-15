begin;

create table public.support_threads (
 user_id uuid primary key references auth.users(id) on delete cascade,
 customer_read_id bigint not null default 0, admin_read_id bigint not null default 0,
 last_message_id bigint not null default 0,
 updated_at timestamptz not null default now()
);
create table public.support_messages (
 id bigint generated always as identity primary key,
 user_id uuid not null references public.support_threads(user_id) on delete cascade,
 actor_id uuid not null references auth.users(id),
 author text not null check(author in ('customer','admin')),
 body text not null check(length(body) between 1 and 2000),
 request_id uuid not null,
 created_at timestamptz not null default now(),
 unique(actor_id,request_id)
);
create index support_messages_thread on public.support_messages(user_id,id desc);
create index support_messages_rate on public.support_messages(actor_id,created_at desc);
create index support_threads_recent on public.support_threads(last_message_id desc);
alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;
create policy "Private chat threads" on public.support_threads for select to authenticated
 using(user_id=auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "Private chat messages" on public.support_messages for select to authenticated
 using(user_id=auth.uid() or exists(select 1 from public.admin_users where user_id=auth.uid()));
revoke all on public.support_threads,public.support_messages from public,anon,authenticated;
grant select on public.support_threads,public.support_messages to authenticated;

-- A customer cannot choose another recipient or impersonate an administrator.
create function public.send_support_message(p_request_id uuid,p_body text,p_customer_id uuid default null,p_expected_actor uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid:=auth.uid(); target uuid; role_name text; previous support_messages%rowtype; result support_messages%rowtype;
begin
 if who is null or (p_expected_actor is not null and p_expected_actor<>who) then raise exception 'SIGN_IN_REQUIRED';end if;
 if p_request_id is null or p_body is null or length(trim(p_body)) not between 1 and 2000 then raise exception 'INVALID_MESSAGE';end if;
 if p_customer_id is not null then
  if not exists(select 1 from admin_users where user_id=who) then raise exception 'ADMIN_REQUIRED';end if;
  target:=p_customer_id;role_name:='admin';
  if not exists(select 1 from support_threads where user_id=target) then raise exception 'CONVERSATION_NOT_FOUND';end if;
 else target:=who;role_name:='customer';end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,73));
 select * into previous from support_messages where actor_id=who and request_id=p_request_id;
 if found then
  if previous.user_id<>target or previous.author<>role_name or previous.body<>trim(p_body) then raise exception 'MESSAGE_CONFLICT';end if;
  return to_jsonb(previous)-'actor_id'-'request_id';
 end if;
 if (select count(*) from support_messages where actor_id=who and created_at>now()-interval '1 minute')>=(case when role_name='admin' then 60 else 5 end)
 or (role_name='customer' and (select count(*) from support_messages where actor_id=who and created_at>now()-interval '1 day')>=100)
 then raise exception 'MESSAGE_LIMIT';end if;
 insert into support_threads(user_id) values(target) on conflict(user_id) do nothing;
 -- Serialize writes to one thread, including customer/admin concurrent replies.
 perform 1 from support_threads where user_id=target for update;
 insert into support_messages(user_id,actor_id,author,body,request_id)
 values(target,who,role_name,trim(p_body),p_request_id) returning * into result;
 update support_threads set last_message_id=result.id,updated_at=result.created_at where user_id=target;
 if role_name='admin' then insert into admin_activity(actor_id,action,target) values(who,'chat-reply',result.id::text);end if;
 return to_jsonb(result)-'actor_id'-'request_id';
end $$;

create function public.get_support_chat(p_customer_id uuid default null,p_before bigint default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid:=auth.uid();target uuid:=coalesce(p_customer_id,auth.uid());items jsonb;first_id bigint;unread bigint;
begin
 if who is null then raise exception 'SIGN_IN_REQUIRED';end if;
 if p_customer_id is not null and not exists(select 1 from admin_users where user_id=who) then raise exception 'ADMIN_REQUIRED';end if;
 select coalesce(jsonb_agg(to_jsonb(m)-'actor_id'-'request_id' order by id),'[]'::jsonb),min(id) into items,first_id
 from(select * from support_messages where user_id=target and (p_before is null or id<p_before) order by id desc limit 50)m;
 select count(*) into unread from support_messages m join support_threads t using(user_id)
 where m.user_id=target and m.author=case when p_customer_id is null then 'admin' else 'customer' end
 and m.id>case when p_customer_id is null then t.customer_read_id else t.admin_read_id end;
 return jsonb_build_object('messages',items,'hasMore',exists(select 1 from support_messages where user_id=target and id<first_id),'unread',unread);
end $$;

create function public.mark_support_read(p_message_id bigint,p_customer_id uuid default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid:=auth.uid();target uuid:=coalesce(p_customer_id,auth.uid());
begin
 if who is null then raise exception 'SIGN_IN_REQUIRED';end if;
 if p_customer_id is not null and not exists(select 1 from admin_users where user_id=who) then raise exception 'ADMIN_REQUIRED';end if;
 if not exists(select 1 from support_messages where user_id=target and id=p_message_id) then raise exception 'MESSAGE_NOT_FOUND';end if;
 if p_customer_id is null then update support_threads set customer_read_id=greatest(customer_read_id,p_message_id) where user_id=target;
 else update support_threads set admin_read_id=greatest(admin_read_id,p_message_id) where user_id=target;end if;
end $$;

create function public.admin_support_inbox(p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare items jsonb;
begin
 if auth.uid() is null or not exists(select 1 from admin_users where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED';end if;
 if p_offset is null or p_offset<0 or p_offset>10000 then raise exception 'INVALID_PAGE';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by last_message_id desc),'[]'::jsonb) into items from(
  select t.user_id,t.last_message_id,t.updated_at,
   coalesce(nullif(to_jsonb(u)->'raw_user_meta_data'->>'full_name',''),nullif(to_jsonb(u)->>'email',''),nullif(to_jsonb(u)->>'phone',''),'Customer') as name,
   coalesce(nullif(to_jsonb(u)->>'email',''),to_jsonb(u)->>'phone','') as contact,
   left(m.body,120) as preview,m.author as last_author,
   (select count(*) from support_messages s where s.user_id=t.user_id and s.author='customer' and s.id>t.admin_read_id) as unread
  from support_threads t join auth.users u on u.id=t.user_id join support_messages m on m.id=t.last_message_id
  order by t.last_message_id desc limit 40 offset p_offset
 )x;
 return jsonb_build_object('threads',items,'hasMore',(select count(*) from support_threads)>p_offset+40);
end $$;

revoke all on function public.send_support_message(uuid,text,uuid,uuid),public.get_support_chat(uuid,bigint),public.mark_support_read(bigint,uuid),public.admin_support_inbox(integer) from public,anon;
grant execute on function public.send_support_message(uuid,text,uuid,uuid),public.get_support_chat(uuid,bigint),public.mark_support_read(bigint,uuid),public.admin_support_inbox(integer) to authenticated;
commit;
