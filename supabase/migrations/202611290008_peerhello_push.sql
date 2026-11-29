-- Peerhello step 6: "Push first, email as backup." Apply after 202611280007_security_fixes.sql, with the matching
-- app code. Safe to run again.
--
-- The server sends a request to every stored address, so only the browser makers' push services are accepted.
-- Without that rule a member could make the server call any address they liked.

create or replace function public.d2p_push_endpoint_ok(address text) returns boolean language sql immutable as $$
  select coalesce(char_length(address) <= 1000 and address ~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9._~:/?&=%+!-]+$', false)
$$;

create table if not exists public.d2p_push_subscriptions (
  endpoint text primary key check (public.d2p_push_endpoint_ok(endpoint)),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{60,120}=*$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,48}=*$'),
  created_at timestamptz not null default now()
);
create index if not exists d2p_push_subscriptions_member_idx on public.d2p_push_subscriptions (member_id);
alter table public.d2p_push_subscriptions enable row level security;
revoke all on public.d2p_push_subscriptions from anon, authenticated;

-- A browser belongs to whoever is signed in on it now. Each member keeps at most their 8 newest browsers.
create or replace function public.d2p_push_save(address text, key text, secret text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if not public.d2p_push_endpoint_ok(address) or coalesce(key, '') !~ '^[A-Za-z0-9_-]{60,120}=*$'
    or coalesce(secret, '') !~ '^[A-Za-z0-9_-]{16,48}=*$' then
    raise exception 'D2P: This browser''s notification service is not supported.';
  end if;
  insert into public.d2p_push_subscriptions (endpoint, member_id, p256dh, auth) values (address, me, key, secret)
    on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.d2p_push_subscriptions s where s.member_id = me and s.endpoint not in (
    select x.endpoint from public.d2p_push_subscriptions x where x.member_id = me order by x.created_at desc, x.endpoint limit 8);
end $$;

create or replace function public.d2p_push_remove(address text) returns void language sql security definer set search_path = public as $$
  delete from public.d2p_push_subscriptions where endpoint = address and member_id = public.d2p_uid()
$$;

-- "No repeated pings." Two limits that withdrawing or cancelling cannot get around (both count in d2p_rate_hits,
-- which keeps its own record), and one rule for repeated notices.
create or replace function public.d2p_limit_connections() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.d2p_rate_hit('connect:' || new.requester_id, 30, 86400) then
    raise exception 'D2P: You have sent many requests today. Please try again tomorrow.';
  end if;
  return new;
end $$;

create or replace function public.d2p_limit_hellos() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.d2p_rate_hit('hello:' || new.requester, 5, 86400) then
    raise exception 'D2P: You have sent several hellos today. Please try again tomorrow.';
  end if;
  return new;
end $$;
drop trigger if exists d2p_limit_hellos on public.d2p_hellos;
create trigger d2p_limit_hellos before insert on public.d2p_hellos for each row execute function public.d2p_limit_hellos();

-- The same courtesy notice from the same person is delivered once in a while, not on every tap.
-- An SOS is never held back.
create or replace function public.d2p_quiet_repeats() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.title ~ '( says thanks| is running late| agreed to swap contact details| sent a connection request| asks to switch the meeting point\. Confirm to switch\.)$'
    and exists (select 1 from public.d2p_notifications n where n.member_id = new.member_id and n.title = new.title
      and n.created_at > now() - case when new.title like '% is running late' then interval '10 minutes' else interval '1 day' end) then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists d2p_quiet_repeats on public.d2p_notifications;
create trigger d2p_quiet_repeats before insert on public.d2p_notifications for each row execute function public.d2p_quiet_repeats();

revoke all on function public.d2p_limit_connections(), public.d2p_limit_hellos(), public.d2p_quiet_repeats() from public, anon, authenticated;

revoke all on function public.d2p_push_endpoint_ok(text), public.d2p_push_save(text, text, text), public.d2p_push_remove(text)
  from public, anon, authenticated;
grant execute on function public.d2p_push_save(text, text, text), public.d2p_push_remove(text) to authenticated;
grant select, delete on public.d2p_push_subscriptions to service_role;
-- the check constraint runs this when the table is written
grant execute on function public.d2p_push_endpoint_ok(text) to service_role;
