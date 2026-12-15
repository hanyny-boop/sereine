begin;
create table if not exists public.guest_messages (
 id uuid primary key, token_hash text not null check(length(token_hash)=64), rate_hash text not null,
 topic text not null check(topic in('product','other')), subject text not null check(length(subject) between 3 and 160),
 body text not null check(length(body) between 10 and 3000), reply text not null default '',
 status text not null default 'open' check(status in('open','answered','closed')), revision integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.guest_messages enable row level security;
revoke all on public.guest_messages from anon,authenticated;
create index if not exists guest_messages_rate_created on public.guest_messages(rate_hash,created_at);
create or replace function public.submit_guest_message(p_id uuid,p_token text,p_rate text,p_topic text,p_subject text,p_body text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare existing guest_messages%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended('guest-message-submit',22));
 select * into existing from guest_messages where id=p_id;
 if found then
  if existing.token_hash<>p_token or existing.subject<>trim(p_subject) or existing.body<>trim(p_body) or existing.topic<>p_topic then raise exception 'MESSAGE_CONFLICT';end if;
  return p_id;
 end if;
 if (select count(*) from guest_messages where rate_hash=p_rate and created_at>now()-interval '1 day')>=5
 or (select count(*) from guest_messages where created_at>now()-interval '1 hour')>=100 then raise exception 'MESSAGE_LIMIT';end if;
 insert into guest_messages(id,token_hash,rate_hash,topic,subject,body) values(p_id,p_token,p_rate,p_topic,trim(p_subject),trim(p_body));
 return p_id;
end $$;
revoke all on function public.submit_guest_message(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_guest_message(uuid,text,text,text,text,text) to service_role;
commit;
