begin;
create table public.customer_messages (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 topic text not null check(topic in('order','product','privacy','feedback','other')),
 subject text not null check(length(subject) between 3 and 160),
 body text not null check(length(body) between 10 and 3000),
 reply text not null default '', status text not null default 'open' check(status in('open','answered','closed')),
 revision integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.customer_messages enable row level security;
create policy "Read own customer care messages" on public.customer_messages for select to authenticated using(user_id=auth.uid());
create function public.submit_customer_message(p_id uuid,p_topic text,p_subject text,p_body text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare who uuid:=auth.uid(); existing customer_messages%rowtype;
begin
 if who is null then raise exception 'SIGN_IN_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtextextended(who::text,22));
 select * into existing from customer_messages where id=p_id;
 if found then
  if existing.user_id<>who or existing.body<>trim(p_body) or existing.subject<>trim(p_subject) or existing.topic<>p_topic then raise exception 'MESSAGE_CONFLICT';end if;
  return p_id;
 end if;
 if (select count(*) from customer_messages where user_id=who and created_at>now()-interval '1 day')>=5 then raise exception 'MESSAGE_LIMIT';end if;
 insert into customer_messages(id,user_id,topic,subject,body) values(p_id,who,p_topic,trim(p_subject),trim(p_body));
 return p_id;
end $$;
revoke all on function public.submit_customer_message(uuid,text,text,text) from public,anon;
grant execute on function public.submit_customer_message(uuid,text,text,text) to authenticated;
-- No anonymous inserts, client updates or public disclosure of customer correspondence.
revoke insert,update,delete on public.customer_messages from anon,authenticated;
commit;
