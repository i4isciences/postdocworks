-- Doc2Postdoc member dashboard: Peerhello (Say hello), Landra (travel companion), eyewee,
-- badges and points. Source: Member Dashboard v8.2 poster, Peerhello and Landra step decks.
--
-- Access model: every new table has row level security on and NO client grants. Members reach
-- data only through the security definer d2p_* functions below, which enforce the rules
-- (first accept wins, locked needs with read log, both-at-once contact reveal, points once).

-- ---------------------------------------------------------------------------
-- 1. Close holes in the earlier schema
-- ---------------------------------------------------------------------------
-- Any signed-in user could read every profile column (email, marital status, diet) and edit
-- their own credibility_score / verified_badges directly.
drop policy if exists "profiles are visible to signed in members" on public.doc2postdoc_profiles;
drop policy if exists "members read own profile" on public.doc2postdoc_profiles;
create policy "members read own profile" on public.doc2postdoc_profiles for select to authenticated using (id = auth.uid());
revoke insert, update, delete on public.doc2postdoc_profiles from anon, authenticated;

drop policy if exists "members send connection requests" on public.doc2postdoc_connections;
drop policy if exists "recipients update connection status" on public.doc2postdoc_connections;
revoke insert, update, delete on public.doc2postdoc_connections from anon, authenticated;

drop policy if exists "members read experience" on public.doc2postdoc_experience;
drop policy if exists "members read education" on public.doc2postdoc_education;
drop policy if exists "members read certifications" on public.doc2postdoc_certifications;
drop policy if exists "members read achievements" on public.doc2postdoc_achievements;

-- Self-entered credibility and self-recorded mentorship ratings are retired; the old feed and
-- message features are no longer part of the product. Data is kept, writes are closed.
revoke insert, update, delete on public.doc2postdoc_credibility_inputs, public.doc2postdoc_credibility_runs,
  public.doc2postdoc_mentorship_outcomes, public.doc2postdoc_posts, public.doc2postdoc_conversations,
  public.doc2postdoc_messages from anon, authenticated;
revoke select on public.doc2postdoc_mentor_reputation from anon, authenticated;
revoke all on function public.score_my_doc2postdoc_credibility() from public, anon, authenticated;
revoke all on function public.find_doc2postdoc_matches(uuid, integer) from public, anon, authenticated;

alter table public.eyewee_waitlist add column if not exists country text not null default '';
alter table public.eyewee_waitlist add column if not exists feedback text not null default '';
alter table public.eyewee_waitlist add column if not exists consent_email boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Profile columns
-- ---------------------------------------------------------------------------
alter table public.doc2postdoc_profiles
  add column if not exists stage_code text not null default '' check (stage_code in ('', 'doc1', 'doc2', 'postdoc', 'faculty')),
  add column if not exists thesis_topic text not null default '',
  add column if not exists focus_keywords text[] not null default '{}',
  add column if not exists city text not null default '',
  add column if not exists state_province text not null default '',
  add column if not exists country text not null default '',
  add column if not exists continent text not null default '',
  add column if not exists orcid_id text not null default '',
  add column if not exists orcid_verified_at timestamptz,
  add column if not exists pubmed_id text not null default '',
  add column if not exists say_hello_opt_in boolean not null default false,
  add column if not exists last_active_at timestamptz not null default now(),
  add column if not exists plan text not null default 'free' check (plan in ('free', 'member')),
  add column if not exists eyewee_id text,
  add column if not exists eyewee_public boolean not null default false,
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.doc2postdoc_profiles(id) on delete set null,
  add column if not exists faculty_endorsed_at timestamptz,
  add column if not exists platform_proven_until timestamptz;

create unique index if not exists doc2postdoc_profiles_eyewee_id_idx on public.doc2postdoc_profiles (eyewee_id);
create unique index if not exists doc2postdoc_profiles_referral_idx on public.doc2postdoc_profiles (referral_code);
create unique index if not exists doc2postdoc_profiles_verified_orcid_idx on public.doc2postdoc_profiles (orcid_id) where orcid_verified_at is not null;

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
-- Launch switches. Both services stay off until launch; turn one on in the SQL editor:
--   update public.d2p_flags set enabled = true where name = 'matching';   -- or 'landra'
create table public.d2p_flags (
  name text primary key,
  enabled boolean not null default false
);
insert into public.d2p_flags (name) values ('matching'), ('landra');

create table public.d2p_contacts (
  member_id uuid primary key references public.doc2postdoc_profiles(id) on delete cascade,
  phone text not null default '',
  note text not null default ''
);
create table public.d2p_blocks (
  blocker uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  blocked uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create table public.d2p_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  target uuid references public.doc2postdoc_profiles(id) on delete set null,
  context text not null default '',
  category text not null check (category in ('safety', 'conduct', 'content', 'ip', 'privacy')),
  description text not null check (char_length(description) between 10 and 5000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);
create table public.d2p_notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  title text not null,
  href text not null default '/dashboard',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index d2p_notifications_member_idx on public.d2p_notifications (member_id, created_at desc);

create table public.d2p_points (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  kind text not null check (kind in ('profile_complete', 'session', 'referral', 'endorsement', 'eyewee', 'trip')),
  ref text not null,
  points integer not null check (points > 0),
  created_at timestamptz not null default now(),
  unique (member_id, kind, ref)
);
create table public.d2p_endorsements (
  giver uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  receiver uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (giver, receiver),
  check (giver <> receiver)
);

create table public.d2p_hellos (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  field text not null,
  reach text not null check (reach in ('campus', 'department', 'city', 'state', 'country', 'continent', 'world')),
  ring text not null default 'connections' check (ring in ('connections', 'wider')),
  status text not null default 'open' check (status in ('open', 'accepted', 'cancelled', 'expired')),
  accepted_by uuid references public.doc2postdoc_profiles(id) on delete set null,
  notify_when_free boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- One open request at a time.
create unique index d2p_hellos_one_open_idx on public.d2p_hellos (requester) where status = 'open';
create table public.d2p_hello_invites (
  hello_id uuid not null references public.d2p_hellos(id) on delete cascade,
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  ring text not null,
  response text check (response in ('accepted', 'not_now')),
  primary key (hello_id, member_id)
);
-- a = the member who said hello, b = the member who accepted. No message text is ever stored.
create table public.d2p_sessions (
  id uuid primary key default gen_random_uuid(),
  hello_id uuid not null unique references public.d2p_hellos(id) on delete cascade,
  a uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  b uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  a_tips boolean not null default false,
  b_tips boolean not null default false,
  a_public boolean not null default false,
  b_public boolean not null default false,
  a_swap boolean not null default false,
  b_swap boolean not null default false,
  swapped_at timestamptz,
  a_confirmed boolean not null default false,
  b_confirmed boolean not null default false,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.d2p_trips (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'open', 'paused', 'matched', 'confirmed', 'completed', 'cancelled')),
  step integer not null default 1 check (step between 1 and 10),
  who text not null check (who in ('myself', 'family', 'family_children', 'parents')),
  special_needs boolean not null default false,
  when_kind text not null check (when_kind in ('fixed', 'range', 'last_minute', 'planning')),
  where_kind text not null check (where_kind in ('fixed', 'flexible', 'layover', 'airline')),
  arrival_date date,
  arrival_date_end date,
  airport text not null check (airport in ('ORD', 'STL', 'DEL')),
  flight_no text not null default '',
  care_level text not null default 'standard' check (care_level in ('standard', 'strong')),
  meet_airport text not null default '',
  meet_city text not null default '',
  main_point text not null default 'airport' check (main_point in ('airport', 'city')),
  meeting_window text not null default '',
  help_kind text not null default 'pickup' check (help_kind in ('pickup', 'travel')),
  onward text not null default '',
  switch_requested_by uuid,
  companion uuid references public.doc2postdoc_profiles(id) on delete set null,
  sent_at timestamptz,
  met_at timestamptz,
  requester_done boolean not null default false,
  companion_done boolean not null default false,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index d2p_trips_one_active_idx on public.d2p_trips (requester) where status not in ('completed', 'cancelled');
-- Locked tier. Bag counts, child counts and needs: tick-boxes and numbers only, never names.
create table public.d2p_trip_needs (
  trip_id uuid primary key references public.d2p_trips(id) on delete cascade,
  wheelchair boolean not null default false,
  walks_slowly boolean not null default false,
  special_food boolean not null default false,
  checked_bags integer not null default 0 check (checked_bags between 0 and 20),
  carry_on integer not null default 0 check (carry_on between 0 and 20),
  bag_heavy boolean not null default false,
  cart_porter boolean not null default false,
  children_under_5 integer not null default 0 check (children_under_5 between 0 and 10),
  children_5_12 integer not null default 0 check (children_5_12 between 0 and 10),
  children_13_17 integer not null default 0 check (children_13_17 between 0 and 10)
);
create table public.d2p_needs_reads (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.d2p_trips(id) on delete cascade,
  reader uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  read_at timestamptz not null default now()
);
create table public.d2p_trip_offers (
  trip_id uuid not null references public.d2p_trips(id) on delete cascade,
  helper uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  luggage text not null check (luggage in ('yes', 'carry_on', 'no')),
  bag_capacity integer not null default 0 check (bag_capacity between 0 and 20),
  share_name text not null,
  share_phone text not null,
  status text not null default 'offered' check (status in ('offered', 'chosen', 'declined')),
  created_at timestamptz not null default now(),
  primary key (trip_id, helper)
);
create table public.d2p_trip_checks (
  trip_id uuid not null references public.d2p_trips(id) on delete cascade,
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  parent_agrees boolean not null default false,
  stays_responsible boolean not null default false,
  responsibility boolean not null default false,
  video boolean not null default false,
  share_name text not null default '',
  share_phone text not null default '',
  point_confirmed boolean not null default false,
  primary key (trip_id, member_id)
);
-- Insurance: only "verified" and the expiry date are stored, never the document. Checked by hand.
create table public.d2p_insurance (
  member_id uuid primary key references public.doc2postdoc_profiles(id) on delete cascade,
  expires_on date not null
);
create table public.d2p_eyewee_uses (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  tool text not null,
  used_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['d2p_flags','d2p_contacts','d2p_blocks','d2p_reports','d2p_notifications','d2p_points','d2p_endorsements',
    'd2p_hellos','d2p_hello_invites','d2p_sessions','d2p_trips','d2p_trip_needs','d2p_needs_reads','d2p_trip_offers',
    'd2p_trip_checks','d2p_insurance','d2p_eyewee_uses']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------------
create function public.d2p_uid() returns uuid language plpgsql stable set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'D2P: Sign in first.'; end if;
  return auth.uid();
end $$;

create function public.d2p_open(flag text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select enabled from public.d2p_flags where name = flag), false) $$;

create function public.d2p_profile(p uuid) returns public.doc2postdoc_profiles language sql stable security definer set search_path = public as
$$ select * from public.doc2postdoc_profiles where id = p $$;

create function public.d2p_verified(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.doc2postdoc_profiles where id = p and orcid_verified_at is not null) $$;

create function public.d2p_institutional(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users where id = p and email_confirmed_at is not null
    and lower(email) ~ '@([a-z0-9-]+\.)+(edu|edu\.[a-z]{2}|ac\.[a-z]{2}|res\.in)$')
$$;

create function public.d2p_blocked(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.d2p_blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;

create function public.d2p_connected(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.doc2postdoc_connections where status = 'accepted'
    and ((requester_id = x and recipient_id = y) or (requester_id = y and recipient_id = x)))
$$;

create function public.d2p_badges(p uuid) returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when orcid_verified_at is not null then 'Publication-Verified' end,
    case when faculty_endorsed_at is not null then 'Faculty-Endorsed' end,
    case when platform_proven_until > now() then 'Platform-Proven' end], null)
  from public.doc2postdoc_profiles where id = p
$$;

create function public.d2p_short_name(n text) returns text language sql immutable as $$
  select case when btrim(n) = '' then 'Member'
    when position(' ' in btrim(n)) = 0 then btrim(n)
    else split_part(btrim(n), ' ', 1) || ' ' || upper(left(regexp_replace(btrim(n), '^.*\s', ''), 1)) || '.' end
$$;

create function public.d2p_shared(x uuid, y uuid) returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select lower(unnest(focus_keywords)) as k from public.doc2postdoc_profiles where id = x
    intersect select lower(unnest(focus_keywords)) from public.doc2postdoc_profiles where id = y) s
$$;

-- The only shape in which one member sees another. Never includes contact details.
create function public.d2p_card(p uuid, viewer uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', public.d2p_short_name(display_name), 'stage', stage_code, 'field', pillar,
    'institution', institution, 'languages', languages, 'verified', orcid_verified_at is not null,
    'badges', to_jsonb(public.d2p_badges(id)), 'shared', to_jsonb(public.d2p_shared(id, viewer)),
    'trips', (select count(*) from public.d2p_trips t where t.status = 'completed' and t.companion = p))
  from public.doc2postdoc_profiles where id = p
$$;

create function public.d2p_contact(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', pr.display_name, 'email', u.email, 'phone', coalesce(c.phone, ''), 'note', coalesce(c.note, ''))
  from public.doc2postdoc_profiles pr join auth.users u on u.id = pr.id
  left join public.d2p_contacts c on c.member_id = pr.id where pr.id = p
$$;

create function public.d2p_notify(p uuid, title text, href text default '/dashboard') returns void language sql security definer set search_path = public as
$$ insert into public.d2p_notifications (member_id, title, href) values (p, title, href) $$;

-- 100 points in a rolling 90 days earns Platform-Proven for 12 months, renewed through use.
create function public.d2p_award(p uuid, k text, r text, n integer) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.d2p_points (member_id, kind, ref, points) values (p, k, r, n) on conflict do nothing;
  if found and (select coalesce(sum(points), 0) from public.d2p_points where member_id = p and created_at > now() - interval '90 days') >= 100 then
    update public.doc2postdoc_profiles set platform_proven_until = now() + interval '12 months' where id = p;
  end if;
end $$;

create function public.d2p_on_verified() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.orcid_verified_at is null and new.orcid_verified_at is not null and new.referred_by is not null then
    perform public.d2p_award(new.referred_by, 'referral', new.id::text, 25);
  end if;
  return new;
end $$;
create trigger d2p_profile_verified after update of orcid_verified_at on public.doc2postdoc_profiles
  for each row execute function public.d2p_on_verified();

create function public.d2p_checklist(p public.doc2postdoc_profiles) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'Name', p.display_name <> '', 'ORCID iD or PubMed ID', p.orcid_id <> '' or p.pubmed_id <> '',
    'ORCID verification', p.orcid_verified_at is not null, 'Stage', p.stage_code <> '', 'Broad field', p.pillar <> '',
    'Institution or workplace', p.institution <> '', 'City', p.city <> '', 'Country', p.country <> '',
    'Focus keywords', cardinality(p.focus_keywords) > 0, 'Languages', p.languages <> '')
$$;

create function public.d2p_code(len integer) returns text language sql volatile as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, len)
$$;
create function public.d2p_new_eyewee_id() returns text language sql volatile as
$$ select public.d2p_code(4) || '-' || public.d2p_code(4) || '-' || public.d2p_code(1) $$;

create function public.d2p_available(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.doc2postdoc_profiles where id = p and orcid_verified_at is not null
    and say_hello_opt_in and last_active_at > now() - interval '14 days')
$$;

create function public.d2p_same(x text, y text) returns boolean language sql immutable as
$$ select btrim(x) <> '' and lower(btrim(x)) = lower(btrim(y)) $$;

create function public.d2p_in_reach(x uuid, y uuid, reach text) returns boolean language sql stable security definer set search_path = public as $$
  select case reach
    when 'campus' then public.d2p_same(m.institution, o.institution)
    when 'department' then public.d2p_same(m.institution, o.institution) and public.d2p_same(m.department, o.department)
    when 'city' then public.d2p_same(m.city, o.city) and public.d2p_same(m.country, o.country)
    when 'state' then public.d2p_same(m.state_province, o.state_province) and public.d2p_same(m.country, o.country)
    when 'country' then public.d2p_same(m.country, o.country)
    when 'continent' then public.d2p_same(m.continent, o.continent)
    else true end
  from public.doc2postdoc_profiles m, public.doc2postdoc_profiles o where m.id = x and o.id = y
$$;

-- Wider ring: not connections, same field, available, opted in to wider requests.
create function public.d2p_wider_pool(me uuid, f text, reach text) returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.doc2postdoc_profiles o where o.id <> me and o.pillar = f and o.broadcast_opt_in
    and public.d2p_available(o.id) and not public.d2p_connected(me, o.id) and not public.d2p_blocked(me, o.id)
    and public.d2p_in_reach(me, o.id, reach)
$$;

create function public.d2p_housekeeping(me uuid) returns void language plpgsql security definer set search_path = public as $$
declare h record;
begin
  update public.d2p_hellos set status = 'expired' where status = 'open' and expires_at <= now();
  -- Needs, bag and child counts are deleted 30 days after the trip.
  delete from public.d2p_trip_needs n using public.d2p_trips t where t.id = n.trip_id and t.closed_at < now() - interval '30 days';
  for h in select * from public.d2p_hellos where requester = me and notify_when_free and status = 'expired' loop
    if (select count(*) from public.d2p_wider_pool(me, h.field, h.reach)) >= 3 then
      update public.d2p_hellos set notify_when_free = false where id = h.id;
      perform public.d2p_notify(me, 'People in your field are free now', '/dashboard/peerhello');
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Member functions: dashboard and profile
-- ---------------------------------------------------------------------------
create function public.d2p_me() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); p public.doc2postdoc_profiles; list jsonb; done integer; total integer; s record; hero jsonb; trip jsonb;
begin
  update public.doc2postdoc_profiles set last_active_at = now(),
    eyewee_id = coalesce(eyewee_id, public.d2p_new_eyewee_id()), referral_code = coalesce(referral_code, public.d2p_code(8))
    where id = me;
  perform public.d2p_housekeeping(me);
  p := public.d2p_profile(me);
  if p.id is null then raise exception 'D2P: Your member profile was not found.'; end if;
  list := public.d2p_checklist(p);
  select count(*) filter (where value = 'true'::jsonb), count(*) into done, total from jsonb_each(list);
  if done = total then perform public.d2p_award(me, 'profile_complete', 'once', 20); p := public.d2p_profile(me); end if;

  -- One thing first: a person who replied, then someone saying hello, then the trip.
  select * into s from public.d2p_sessions where (a = me or b = me) and confirmed_at is null
    and not public.d2p_blocked(a, b) order by created_at desc limit 1;
  if s.id is not null then
    hero := jsonb_build_object('type', 'session', 'sessionId', s.id, 'iAsked', s.a = me,
      'partner', public.d2p_card(case when s.a = me then s.b else s.a end, me));
  elsif exists (select 1 from public.d2p_hello_invites i join public.d2p_hellos h on h.id = i.hello_id
      where i.member_id = me and i.response is null and h.status = 'open') then
    hero := jsonb_build_object('type', 'invite');
  end if;
  select jsonb_build_object('id', id, 'step', step, 'status', status, 'airport', airport, 'arrival', arrival_date, 'who', who)
    into trip from public.d2p_trips where requester = me and status not in ('completed', 'cancelled');

  return jsonb_build_object(
    'profile', to_jsonb(p), 'contact', public.d2p_contact(me),
    'checklist', list, 'percent', round(done * 100.0 / total),
    'badges', to_jsonb(public.d2p_badges(me)),
    'institutional', public.d2p_institutional(me),
    'points90', (select coalesce(sum(points), 0) from public.d2p_points where member_id = me and created_at > now() - interval '90 days'),
    'pointsLog', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'points', points, 'at', created_at) order by created_at desc), '[]')
      from public.d2p_points where member_id = me and created_at > now() - interval '90 days'),
    'eyeweePoints', (select coalesce(sum(points), 0) from public.d2p_points where member_id = me and kind = 'eyewee'),
    'usage', (select count(*) from public.d2p_eyewee_uses where member_id = me and used_at >= date_trunc('month', now())),
    'sessionsMonth', (select count(*) from public.d2p_sessions where (a = me or b = me) and confirmed_at >= date_trunc('month', now())),
    'network', (select jsonb_build_object(
        'peers', count(*) filter (where o.stage_code not in ('faculty') and not (o.stage_code = 'postdoc' and p.stage_code in ('doc1', 'doc2'))),
        'mentors', count(*) filter (where o.stage_code = 'postdoc' and p.stage_code in ('doc1', 'doc2')),
        'faculty', count(*) filter (where o.stage_code = 'faculty'), 'total', count(*))
      from public.doc2postdoc_connections c join public.doc2postdoc_profiles o on o.id = case when c.requester_id = me then c.recipient_id else c.requester_id end
      where c.status = 'accepted' and (c.requester_id = me or c.recipient_id = me)),
    'requestsWaiting', (select count(*) from public.doc2postdoc_connections where recipient_id = me and status = 'pending'),
    'notifications', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]')
      from (select id, title, href, read_at, created_at from public.d2p_notifications where member_id = me order by created_at desc limit 10) n),
    'hero', hero, 'trip', trip,
    'open', jsonb_build_object('matching', public.d2p_open('matching'), 'landra', public.d2p_open('landra')));
end $$;

create function public.d2p_save_profile(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  update public.doc2postdoc_profiles set
    display_name = left(btrim(coalesce(p->>'display_name', display_name)), 160),
    stage_code = coalesce(p->>'stage_code', stage_code),
    role = case p->>'stage_code' when 'doc1' then 'phd_student'::public.doc2postdoc_role when 'doc2' then 'phd_student'::public.doc2postdoc_role
      when 'postdoc' then 'postdoc'::public.doc2postdoc_role when 'faculty' then 'faculty'::public.doc2postdoc_role else role end,
    pillar = left(coalesce(p->>'pillar', pillar), 120),
    thesis_topic = left(coalesce(p->>'thesis_topic', thesis_topic), 300),
    institution = left(btrim(coalesce(p->>'institution', institution)), 200),
    department = left(btrim(coalesce(p->>'department', department)), 200),
    city = left(btrim(coalesce(p->>'city', city)), 100),
    state_province = left(btrim(coalesce(p->>'state_province', state_province)), 100),
    country = left(btrim(coalesce(p->>'country', country)), 100),
    continent = left(coalesce(p->>'continent', continent), 40),
    usa_region = left(coalesce(p->>'usa_region', usa_region), 40),
    languages = left(coalesce(p->>'languages', languages), 300),
    hobbies = left(coalesce(p->>'hobbies', hobbies), 500),
    academic_memberships = left(coalesce(p->>'academic_memberships', academic_memberships), 500),
    social_memberships = left(coalesce(p->>'social_memberships', social_memberships), 500),
    marital_status = left(coalesce(p->>'marital_status', marital_status), 40),
    dietary = left(coalesce(p->>'dietary', dietary), 40),
    say_hello_opt_in = coalesce((p->>'say_hello_opt_in')::boolean, say_hello_opt_in),
    broadcast_opt_in = coalesce((p->>'broadcast_opt_in')::boolean, broadcast_opt_in),
    profile_completed_at = case when coalesce(p->>'stage_code', stage_code) <> '' and coalesce(p->>'pillar', pillar) <> ''
      then coalesce(profile_completed_at, now()) else profile_completed_at end
  where id = me;
  if p ? 'phone' or p ? 'contact_note' then
    insert into public.d2p_contacts (member_id, phone, note) values (me, left(coalesce(p->>'phone', ''), 40), left(coalesce(p->>'contact_note', ''), 300))
    on conflict (member_id) do update set phone = excluded.phone, note = excluded.note;
  end if;
end $$;

-- Linking is not verifying. Verification is written only by the server after ORCID sign-in, or by hand.
create function public.d2p_link_identity(orcid text, pubmed text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if orcid is not null then
    if orcid <> '' and orcid !~ '^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$' then raise exception 'D2P: Enter a valid ORCID iD.'; end if;
    update public.doc2postdoc_profiles set orcid_verified_at = case when orcid_id = orcid then orcid_verified_at end,
      focus_keywords = case when orcid_id = orcid then focus_keywords else '{}' end, orcid_id = orcid where id = me;
  end if;
  if pubmed is not null then
    if pubmed <> '' and pubmed !~ '^\d{4,9}$' then raise exception 'D2P: Enter a valid PubMed ID.'; end if;
    update public.doc2postdoc_profiles set pubmed_id = pubmed where id = me;
  end if;
end $$;

create function public.d2p_read_notifications() returns void language sql security definer set search_path = public as
$$ update public.d2p_notifications set read_at = now() where member_id = public.d2p_uid() and read_at is null $$;

create function public.d2p_claim_referral(code text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  update public.doc2postdoc_profiles set referred_by = (select id from public.doc2postdoc_profiles where referral_code = upper(code) and id <> me)
  where id = me and referred_by is null and orcid_verified_at is null and created_at > now() - interval '30 days';
end $$;

create function public.d2p_eyewee_settings(make_public boolean, regenerate boolean) returns void language sql security definer set search_path = public as $$
  update public.doc2postdoc_profiles set eyewee_public = coalesce(make_public, eyewee_public),
    eyewee_id = case when regenerate then public.d2p_new_eyewee_id() else eyewee_id end where id = public.d2p_uid()
$$;

create function public.d2p_public_page(code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', public.d2p_short_name(display_name), 'institution', institution, 'field', pillar,
    'verified', orcid_verified_at is not null, 'badges', to_jsonb(public.d2p_badges(id)))
  from public.doc2postdoc_profiles where eyewee_id = upper(code) and eyewee_public
$$;

create function public.d2p_eyewee_use(tool text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); n integer;
begin
  insert into public.d2p_eyewee_uses (member_id, tool) values (me, left(tool, 40));
  select count(*) into n from public.d2p_points where member_id = me and kind = 'eyewee';
  -- 5 points a session, up to 10 in total, at most one award a day.
  if n < 2 and not exists (select 1 from public.d2p_points where member_id = me and kind = 'eyewee' and created_at > now() - interval '1 day') then
    perform public.d2p_award(me, 'eyewee', (n + 1)::text, 5);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Peerhello: people, connections, safety
-- ---------------------------------------------------------------------------
create function public.d2p_people() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); mine public.doc2postdoc_profiles := public.d2p_profile(auth.uid());
begin
  return (select coalesce(jsonb_agg(x.card order by x.shared desc, x.same_field desc, x.active desc), '[]') from (
    select public.d2p_card(o.id, me) || jsonb_build_object('connection',
        (select jsonb_build_object('id', c.id, 'status', c.status, 'mine', c.requester_id = me) from public.doc2postdoc_connections c
         where (c.requester_id = me and c.recipient_id = o.id) or (c.requester_id = o.id and c.recipient_id = me))) as card,
      cardinality(public.d2p_shared(o.id, me)) as shared, (o.pillar = mine.pillar) as same_field, o.last_active_at as active
    from public.doc2postdoc_profiles o
    where o.id <> me and o.stage_code <> '' and o.pillar <> '' and not public.d2p_blocked(me, o.id)
      and (o.pillar = mine.pillar or cardinality(public.d2p_shared(o.id, me)) > 0)
    order by shared desc, same_field desc, active desc limit 50) x);
end $$;

create function public.d2p_connect(target uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if target = me or public.d2p_blocked(me, target) or (public.d2p_profile(target)).id is null then raise exception 'D2P: That member is not available.'; end if;
  if exists (select 1 from public.doc2postdoc_connections where (requester_id = me and recipient_id = target) or (requester_id = target and recipient_id = me)) then
    raise exception 'D2P: A connection request already exists.';
  end if;
  insert into public.doc2postdoc_connections (requester_id, recipient_id, message) values (me, target, 'Connection request');
  perform public.d2p_notify(target, public.d2p_short_name((public.d2p_profile(me)).display_name) || ' sent a connection request', '/dashboard/network');
end $$;

create function public.d2p_connection_action(connection uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); c public.doc2postdoc_connections;
begin
  select * into c from public.doc2postdoc_connections where id = connection and (requester_id = me or recipient_id = me) for update;
  if c.id is null then raise exception 'D2P: Connection not found.'; end if;
  if action = 'withdraw' and c.requester_id = me and c.status = 'pending' then
    delete from public.doc2postdoc_connections where id = c.id;
  elsif action in ('accept', 'decline') and c.recipient_id = me and c.status = 'pending' then
    update public.doc2postdoc_connections set status = case action when 'accept' then 'accepted'::public.connection_status else 'declined'::public.connection_status end where id = c.id;
    if action = 'accept' then
      perform public.d2p_notify(c.requester_id, public.d2p_short_name((public.d2p_profile(me)).display_name) || ' accepted your connection request', '/dashboard/network');
    end if;
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

create function public.d2p_endorse(target uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if not public.d2p_connected(me, target) then raise exception 'D2P: You can endorse accepted connections only.'; end if;
  insert into public.d2p_endorsements (giver, receiver) values (me, target) on conflict do nothing;
  if found then perform public.d2p_award(target, 'endorsement', me::text, 10); end if;
end $$;

create function public.d2p_block(target uuid, undo boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if undo then delete from public.d2p_blocks where blocker = me and blocked = target; return; end if;
  insert into public.d2p_blocks (blocker, blocked) values (me, target) on conflict do nothing;
  delete from public.doc2postdoc_connections where (requester_id = me and recipient_id = target) or (requester_id = target and recipient_id = me);
  delete from public.d2p_hello_invites i using public.d2p_hellos h where h.id = i.hello_id and ((h.requester = me and i.member_id = target) or (h.requester = target and i.member_id = me));
  delete from public.d2p_trip_offers o using public.d2p_trips t where t.id = o.trip_id and ((t.requester = me and o.helper = target) or (t.requester = target and o.helper = me));
  update public.d2p_trips set status = 'cancelled', closed_at = now() where status in ('matched', 'confirmed')
    and ((requester = me and companion = target) or (requester = target and companion = me));
end $$;

create function public.d2p_report(target uuid, context text, category text, description text) returns void language sql security definer set search_path = public as $$
  insert into public.d2p_reports (reporter, target, context, category, description)
  values (public.d2p_uid(), target, left(context, 100), category, btrim(description))
$$;

create function public.d2p_network() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  return jsonb_build_object(
    'connections', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'status', c.status, 'mine', c.requester_id = me,
        'endorsed', exists (select 1 from public.d2p_endorsements e where e.giver = me and e.receiver = o.id),
        'member', public.d2p_card(o.id, me)) order by c.created_at desc), '[]')
      from public.doc2postdoc_connections c join public.doc2postdoc_profiles o on o.id = case when c.requester_id = me then c.recipient_id else c.requester_id end
      where (c.requester_id = me or c.recipient_id = me) and c.status in ('pending', 'accepted') and not public.d2p_blocked(me, o.id)),
    'blocked', (select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked, 'name', public.d2p_short_name(o.display_name))), '[]')
      from public.d2p_blocks b join public.doc2postdoc_profiles o on o.id = b.blocked where b.blocker = me));
end $$;

-- ---------------------------------------------------------------------------
-- 7. Say hello
-- ---------------------------------------------------------------------------
create function public.d2p_say_hello(f text, reach text) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); hid uuid; asked integer;
begin
  if not public.d2p_open('matching') then raise exception 'D2P: Say hello is switched off until launch.'; end if;
  if not public.d2p_verified(me) then raise exception 'D2P: Say hello opens once you are ORCID-verified.'; end if;
  if btrim(coalesce(f, '')) = '' then raise exception 'D2P: Choose a field.'; end if;
  perform public.d2p_housekeeping(me);
  if exists (select 1 from public.d2p_hellos where requester = me and status = 'open') then raise exception 'D2P: You already have an open hello.'; end if;
  update public.d2p_hellos set status = 'cancelled', notify_when_free = false where requester = me and status = 'expired';
  insert into public.d2p_hellos (requester, field, reach, expires_at) values (me, f, reach, now() + interval '2 hours') returning id into hid;
  -- Accepted connections are asked first, all at once.
  insert into public.d2p_hello_invites (hello_id, member_id, ring)
    select hid, o.id, 'connections' from public.doc2postdoc_profiles o
    where o.id <> me and public.d2p_connected(me, o.id) and public.d2p_available(o.id) and not public.d2p_blocked(me, o.id);
  get diagnostics asked = row_count;
  if asked = 0 then update public.d2p_hellos set status = 'expired', expires_at = now() where id = hid; end if;
  perform public.d2p_notify(i.member_id, 'A peer in your field is free to talk. Want to say hello?', '/dashboard/peerhello')
    from public.d2p_hello_invites i where i.hello_id = hid;
  return hid;
end $$;

-- The wider ring opens only when 3 or more people are free. One round of up to 25.
create function public.d2p_widen(hello uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); h public.d2p_hellos;
begin
  perform public.d2p_housekeeping(me);
  select * into h from public.d2p_hellos where id = hello and requester = me for update;
  if h.id is null or h.status <> 'expired' or h.ring <> 'connections' then raise exception 'D2P: The wider ring is not available for this hello.'; end if;
  if (select count(*) from public.d2p_wider_pool(me, h.field, h.reach)) < 3 then
    raise exception 'D2P: Fewer than 3 people are free. We do not broadcast to strangers.';
  end if;
  update public.d2p_hellos set ring = 'wider', status = 'open', expires_at = now() + interval '2 hours' where id = h.id;
  with chosen as (select id from public.d2p_wider_pool(me, h.field, h.reach) as w(id) order by random() limit 25),
  added as (insert into public.d2p_hello_invites (hello_id, member_id, ring) select h.id, id, 'wider' from chosen
    on conflict do nothing returning member_id)
  insert into public.d2p_notifications (member_id, title, href)
    select member_id, 'A peer in your field is free to talk. Want to say hello?', '/dashboard/peerhello' from added;
end $$;

create function public.d2p_hello_action(hello uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if action = 'cancel' then
    update public.d2p_hellos set status = 'cancelled', notify_when_free = false where id = hello and requester = me and status in ('open', 'expired');
  elsif action = 'notify' then
    update public.d2p_hellos set notify_when_free = true where id = hello and requester = me and status = 'expired';
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

-- Accepting is atomic: the first person wins, everyone else is told it was taken.
create function public.d2p_answer_hello(hello uuid, accept boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); asker uuid; sid uuid;
begin
  if not exists (select 1 from public.d2p_hello_invites where hello_id = hello and member_id = me) then raise exception 'D2P: Hello not found.'; end if;
  if not accept then
    update public.d2p_hello_invites set response = 'not_now' where hello_id = hello and member_id = me;
    return jsonb_build_object('taken', false);
  end if;
  if not public.d2p_verified(me) then raise exception 'D2P: You need to be ORCID-verified to accept.'; end if;
  update public.d2p_hellos set status = 'accepted', accepted_by = me
    where id = hello and status = 'open' and expires_at > now() and not public.d2p_blocked(requester, me)
    returning requester into asker;
  if asker is null then return jsonb_build_object('taken', true); end if;
  update public.d2p_hello_invites set response = 'accepted' where hello_id = hello and member_id = me;
  insert into public.d2p_sessions (hello_id, a, b) values (hello, asker, me) returning id into sid;
  perform public.d2p_notify(asker, public.d2p_short_name((public.d2p_profile(me)).display_name) || ' accepted your hello', '/dashboard/peerhello');
  return jsonb_build_object('taken', false, 'sessionId', sid);
end $$;

create function public.d2p_hello_state() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); h public.d2p_hellos;
begin
  perform public.d2p_housekeeping(me);
  select * into h from public.d2p_hellos where requester = me and status in ('open', 'expired') and created_at > now() - interval '7 days'
    order by created_at desc limit 1;
  return jsonb_build_object(
    'mine', case when h.id is not null then to_jsonb(h) || jsonb_build_object(
      'asked', (select count(*) from public.d2p_hello_invites where hello_id = h.id and ring = h.ring),
      'widerFree', (select count(*) from public.d2p_wider_pool(me, h.field, h.reach))) end,
    'incoming', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'field', x.field, 'expires_at', x.expires_at,
        'member', public.d2p_card(x.requester, me))), '[]')
      from public.d2p_hello_invites i join public.d2p_hellos x on x.id = i.hello_id
      where i.member_id = me and i.response is null and x.status = 'open' and not public.d2p_blocked(me, x.requester)),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'partner', public.d2p_card(case when s.a = me then s.b else s.a end, me),
        'me', jsonb_build_object('verified', public.d2p_verified(me),
          'tips', case when s.a = me then s.a_tips else s.b_tips end, 'meetPublic', case when s.a = me then s.a_public else s.b_public end,
          'swap', case when s.a = me then s.a_swap else s.b_swap end, 'confirmed', case when s.a = me then s.a_confirmed else s.b_confirmed end),
        'them', jsonb_build_object('verified', public.d2p_verified(case when s.a = me then s.b else s.a end),
          'tips', case when s.a = me then s.b_tips else s.a_tips end, 'meetPublic', case when s.a = me then s.b_public else s.a_public end,
          'swap', case when s.a = me then s.b_swap else s.a_swap end, 'confirmed', case when s.a = me then s.b_confirmed else s.a_confirmed end),
        'swapped', s.swapped_at is not null, 'confirmedAt', s.confirmed_at,
        -- Shown to both together, only after the swap.
        'contact', case when s.swapped_at is not null then public.d2p_contact(case when s.a = me then s.b else s.a end) end,
        'needsMember', s.a_swap and s.b_swap and s.swapped_at is null) order by s.created_at desc), '[]')
      from public.d2p_sessions s where (s.a = me or s.b = me) and not public.d2p_blocked(s.a, s.b)));
end $$;

create function public.d2p_session_action(session uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); s public.d2p_sessions; is_a boolean; other uuid;
begin
  select * into s from public.d2p_sessions where id = session and (a = me or b = me) for update;
  if s.id is null or public.d2p_blocked(s.a, s.b) then raise exception 'D2P: Session not found.'; end if;
  is_a := s.a = me;
  other := case when is_a then s.b else s.a end;
  if action = 'tips' then
    update public.d2p_sessions set a_tips = a_tips or is_a, b_tips = b_tips or not is_a where id = s.id;
  elsif action = 'public' then
    update public.d2p_sessions set a_public = a_public or is_a, b_public = b_public or not is_a where id = s.id;
  elsif action = 'swap' then
    -- The safety check always comes before the contact swap.
    if not (s.a_tips and s.b_tips and s.a_public and s.b_public) then raise exception 'D2P: Both of you finish the safety check first.'; end if;
    if not (public.d2p_verified(s.a) and public.d2p_verified(s.b)) then raise exception 'D2P: Both of you must be ORCID-verified to swap details.'; end if;
    update public.d2p_sessions set a_swap = a_swap or is_a, b_swap = b_swap or not is_a where id = s.id;
    -- Member plan: one side is enough (pack default, still an open decision).
    update public.d2p_sessions set swapped_at = coalesce(swapped_at, now()) where id = s.id and a_swap and b_swap
      and exists (select 1 from public.doc2postdoc_profiles where id in (s.a, s.b) and plan = 'member');
    perform public.d2p_notify(other, public.d2p_short_name((public.d2p_profile(me)).display_name) || ' agreed to swap contact details', '/dashboard/peerhello');
  elsif action = 'confirm' then
    if not (s.a_tips and s.b_tips and s.a_public and s.b_public) then raise exception 'D2P: Both of you finish the safety check first.'; end if;
    update public.d2p_sessions set a_confirmed = a_confirmed or is_a, b_confirmed = b_confirmed or not is_a where id = s.id;
    update public.d2p_sessions set confirmed_at = now() where id = s.id and a_confirmed and b_confirmed and confirmed_at is null;
    if found then
      perform public.d2p_award(s.a, 'session', s.b::text, 20);
      perform public.d2p_award(s.b, 'session', s.a::text, 20);
    end if;
  elsif action = 'thanks' then
    perform public.d2p_notify(other, public.d2p_short_name((public.d2p_profile(me)).display_name) || ' says thanks', '/dashboard/peerhello');
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. Landra
-- ---------------------------------------------------------------------------
-- Last minute is offered only while the team is on: 10 AM to midnight IST.
create function public.d2p_team_on() returns boolean language sql stable as
$$ select extract(hour from now() at time zone 'Asia/Kolkata') >= 10 $$;

create function public.d2p_my_trip(trip uuid) returns public.d2p_trips language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips;
begin
  select * into t from public.d2p_trips where id = trip and requester = public.d2p_uid() for update;
  if t.id is null then raise exception 'D2P: Trip not found.'; end if;
  return t;
end $$;

create function public.d2p_care(who text, special boolean) returns text language sql immutable as
$$ select case when who in ('parents', 'family_children') or special then 'strong' else 'standard' end $$;

-- Steps 1 to 4 of the trip form.
create function public.d2p_trip_save(step_no integer, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; tid uuid;
begin
  select * into t from public.d2p_trips where requester = me and status not in ('completed', 'cancelled') for update;
  if t.id is not null and t.status <> 'draft' then raise exception 'D2P: Edit the request before changing it.'; end if;
  if step_no = 1 then
    if p->>'when_kind' = 'last_minute' and not public.d2p_team_on() then raise exception 'D2P: Last minute is offered only while our team is on.'; end if;
    if p->>'when_kind' <> 'planning' and nullif(p->>'arrival_date', '') is null then raise exception 'D2P: Add the arrival date.'; end if;
    if nullif(p->>'arrival_date', '')::date < current_date - 1 then raise exception 'D2P: The arrival date is in the past.'; end if;
    if p->>'when_kind' = 'last_minute' and (p->>'arrival_date')::date > current_date + 3 then raise exception 'D2P: Last minute means arriving within 72 hours.'; end if;
    if t.id is null then
      insert into public.d2p_trips (requester, who, when_kind, where_kind, airport)
        values (me, p->>'who', p->>'when_kind', p->>'where_kind', p->>'airport') returning * into t;
    end if;
    update public.d2p_trips set who = p->>'who', when_kind = p->>'when_kind', where_kind = p->>'where_kind', airport = p->>'airport',
      special_needs = coalesce((p->>'special_needs')::boolean, false),
      arrival_date = nullif(p->>'arrival_date', '')::date, arrival_date_end = nullif(p->>'arrival_date_end', '')::date,
      care_level = public.d2p_care(p->>'who', coalesce((p->>'special_needs')::boolean, false)),
      meet_airport = case when airport = p->>'airport' then meet_airport else '' end,
      meet_city = case when airport = p->>'airport' then meet_city else '' end,
      step = greatest(step, 2) where id = t.id;
    return t.id;
  end if;
  if t.id is null or step_no > t.step then raise exception 'D2P: Finish the earlier steps first.'; end if;
  tid := t.id;
  if step_no = 2 then
    insert into public.d2p_trip_needs (trip_id) values (tid) on conflict do nothing;
    update public.d2p_trip_needs set
      wheelchair = coalesce((p->>'wheelchair')::boolean, false), walks_slowly = coalesce((p->>'walks_slowly')::boolean, false),
      special_food = coalesce((p->>'special_food')::boolean, false), bag_heavy = coalesce((p->>'bag_heavy')::boolean, false),
      cart_porter = coalesce((p->>'cart_porter')::boolean, false),
      checked_bags = coalesce((p->>'checked_bags')::integer, 0), carry_on = coalesce((p->>'carry_on')::integer, 0),
      children_under_5 = case when t.who = 'family_children' then coalesce((p->>'children_under_5')::integer, 0) else 0 end,
      children_5_12 = case when t.who = 'family_children' then coalesce((p->>'children_5_12')::integer, 0) else 0 end,
      children_13_17 = case when t.who = 'family_children' then coalesce((p->>'children_13_17')::integer, 0) else 0 end
      where trip_id = tid;
    -- Bags alone never make a trip Strong.
    update public.d2p_trips set care_level = public.d2p_care(who, special_needs or exists (select 1 from public.d2p_trip_needs
      where trip_id = tid and (wheelchair or walks_slowly or special_food))), step = greatest(step, 3) where id = tid;
  elsif step_no = 3 then
    if not (coalesce((p->>'stays_responsible')::boolean, false) and coalesce((p->>'responsibility')::boolean, false)
      and coalesce((p->>'video')::boolean, false) and (t.who <> 'parents' or coalesce((p->>'parent_agrees')::boolean, false))) then
      raise exception 'D2P: Everyone watches the video and agrees before any match.';
    end if;
    insert into public.d2p_trip_checks (trip_id, member_id) values (tid, me) on conflict do nothing;
    update public.d2p_trip_checks set parent_agrees = coalesce((p->>'parent_agrees')::boolean, false),
      stays_responsible = true, responsibility = true, video = true where trip_id = tid and member_id = me;
    update public.d2p_trips set step = greatest(step, 4) where id = tid;
  elsif step_no = 4 then
    if btrim(coalesce(p->>'meet_airport', '')) = '' or btrim(coalesce(p->>'meet_city', '')) = '' or btrim(coalesce(p->>'meeting_window', '')) = '' then
      raise exception 'D2P: Choose both meeting points and a meeting window.';
    end if;
    update public.d2p_trips set meet_airport = left(p->>'meet_airport', 200), meet_city = left(p->>'meet_city', 200),
      -- Strong care: the airport point is main by default.
      main_point = case when care_level = 'strong' then 'airport' else coalesce(p->>'main_point', 'airport') end,
      meeting_window = left(p->>'meeting_window', 100), help_kind = coalesce(p->>'help_kind', 'pickup'),
      onward = left(coalesce(p->>'onward', ''), 200), flight_no = left(coalesce(p->>'flight_no', ''), 20), step = greatest(step, 5)
      where id = tid;
  else raise exception 'D2P: Unknown step.';
  end if;
  return tid;
end $$;

-- Send, edit, pause, resume or cancel a request.
create function public.d2p_trip_request(trip uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips := public.d2p_my_trip(trip);
begin
  if action in ('send', 'resume') and not public.d2p_open('landra') then raise exception 'D2P: Landra is switched off until launch. Your draft is saved.'; end if;
  if action = 'send' and t.status = 'draft' and t.step >= 5 then
    if not exists (select 1 from public.d2p_trip_checks where trip_id = t.id and member_id = t.requester and video and responsibility) then
      raise exception 'D2P: Finish the agreement step first.';
    end if;
    update public.d2p_trips set status = 'open', sent_at = now() where id = t.id;
  elsif action = 'edit' and t.status in ('open', 'paused') then
    delete from public.d2p_trip_offers where trip_id = t.id;
    update public.d2p_trips set status = 'draft', sent_at = null where id = t.id;
  elsif action = 'pause' and t.status = 'open' then update public.d2p_trips set status = 'paused' where id = t.id;
  elsif action = 'resume' and t.status = 'paused' then update public.d2p_trips set status = 'open' where id = t.id;
  elsif action = 'cancel' and t.status not in ('completed', 'cancelled') and t.met_at is null then
    update public.d2p_trips set status = 'cancelled', closed_at = now() where id = t.id;
    if t.companion is not null then perform public.d2p_notify(t.companion, 'A trip you were helping with was cancelled', '/dashboard/landra'); end if;
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

create function public.d2p_can_help(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select public.d2p_verified(p) and public.d2p_institutional(p) $$;

-- City first, then state (after 24 hours), then wider (after 48 hours).
create function public.d2p_trip_visible(t public.d2p_trips, p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select t.status = 'open' and t.requester <> p and public.d2p_can_help(p) and not public.d2p_blocked(t.requester, p)
    and exists (select 1 from public.doc2postdoc_profiles m where m.id = p and (
      public.d2p_same(m.city, case t.airport when 'ORD' then 'Chicago' when 'STL' then 'St. Louis' else 'Delhi' end)
      or (t.sent_at < now() - interval '24 hours' and public.d2p_same(m.state_province, case t.airport when 'ORD' then 'Illinois' when 'STL' then 'Missouri' else 'Delhi' end))
      or t.sent_at < now() - interval '48 hours'))
$$;

create function public.d2p_trip_offer(trip uuid, luggage text, capacity integer, share_name text, share_phone text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips;
begin
  select * into t from public.d2p_trips where id = trip;
  if t.id is null or not public.d2p_trip_visible(t, me) then raise exception 'D2P: Only ORCID-verified members with an institutional email, in reach, can offer.'; end if;
  if btrim(share_name) = '' or btrim(share_phone) = '' then raise exception 'D2P: Add your trip-share contact.'; end if;
  insert into public.d2p_trip_offers (trip_id, helper, luggage, bag_capacity, share_name, share_phone)
    values (trip, me, luggage, coalesce(capacity, 0), left(share_name, 100), left(share_phone, 40))
    on conflict (trip_id, helper) do update set luggage = excluded.luggage, bag_capacity = excluded.bag_capacity,
      share_name = excluded.share_name, share_phone = excluded.share_phone;
  perform public.d2p_notify(t.requester, 'A new Landra offer is in', '/dashboard/landra');
end $$;

create function public.d2p_trip_choose(trip uuid, helper uuid) returns void language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips := public.d2p_my_trip(trip); o public.d2p_trip_offers;
begin
  if t.status <> 'open' then raise exception 'D2P: This request is not waiting for offers.'; end if;
  select * into o from public.d2p_trip_offers x where x.trip_id = t.id and x.helper = d2p_trip_choose.helper;
  if o.helper is null or not public.d2p_can_help(o.helper) or public.d2p_blocked(t.requester, o.helper) then raise exception 'D2P: That offer is not available.'; end if;
  update public.d2p_trips set companion = o.helper, status = 'matched', step = 8 where id = t.id;
  update public.d2p_trip_offers x set status = case when x.helper = o.helper then 'chosen' else 'declined' end where x.trip_id = t.id;
  insert into public.d2p_trip_checks (trip_id, member_id, share_name, share_phone) values (t.id, o.helper, o.share_name, o.share_phone) on conflict do nothing;
  insert into public.d2p_notifications (member_id, title, href)
    select x.helper, case when x.status = 'chosen' then 'You were chosen as a Landra companion. Finish the safety check.'
      else 'Thank you for offering to help. The family chose another companion this time.' end, '/dashboard/landra'
    from public.d2p_trip_offers x where x.trip_id = t.id;
end $$;

-- Locked tier: only the chosen companion (and the requester) may read, and every companion read is logged.
create function public.d2p_trip_needs_view(trip uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; result jsonb;
begin
  select * into t from public.d2p_trips where id = trip;
  if t.id is null or not (t.requester = me or (t.companion = me and t.status in ('matched', 'confirmed', 'completed') and not public.d2p_blocked(t.requester, me))) then
    raise exception 'D2P: These details are locked.';
  end if;
  select to_jsonb(n) - 'trip_id' into result from public.d2p_trip_needs n where n.trip_id = trip;
  if t.companion = me and result is not null then insert into public.d2p_needs_reads (trip_id, reader) values (trip, me); end if;
  return result;
end $$;

create function public.d2p_trip_checklist(t public.d2p_trips, p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.d2p_trip_checks; items jsonb;
begin
  select * into c from public.d2p_trip_checks where trip_id = t.id and member_id = p;
  items := jsonb_build_array(jsonb_build_object('key', 'orcid', 'label', 'ORCID-verified', 'done', public.d2p_verified(p)));
  if p <> t.requester then items := items || jsonb_build_object('key', 'email', 'label', 'Institutional email', 'done', public.d2p_institutional(p)); end if;
  items := items || jsonb_build_object('key', 'video', 'label', 'Safety video watched', 'done', coalesce(c.video, false))
    || jsonb_build_object('key', 'responsibility', 'label', 'Responsibility page accepted', 'done', coalesce(c.responsibility, false));
  if p = t.requester and t.care_level = 'strong' then
    items := items || jsonb_build_object('key', 'insurance', 'label', 'Insurance proof verified',
      'done', exists (select 1 from public.d2p_insurance where member_id = p and expires_on >= coalesce(t.arrival_date, current_date)));
  end if;
  items := items || jsonb_build_object('key', 'share', 'label', 'Trip-share contact added', 'done', coalesce(c.share_name <> '' and c.share_phone <> '', false));
  if p = t.requester then items := items || jsonb_build_object('key', 'point', 'label', 'Meeting point confirmed', 'done', coalesce(c.point_confirmed, false)); end if;
  return items;
end $$;

create function public.d2p_trip_check(trip uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips;
begin
  select * into t from public.d2p_trips where id = trip and status = 'matched' and (requester = me or companion = me) for update;
  if t.id is null then raise exception 'D2P: Trip not found.'; end if;
  insert into public.d2p_trip_checks (trip_id, member_id) values (t.id, me) on conflict do nothing;
  update public.d2p_trip_checks set
    video = video or coalesce((p->>'video')::boolean, false),
    responsibility = responsibility or coalesce((p->>'responsibility')::boolean, false),
    point_confirmed = point_confirmed or coalesce((p->>'point')::boolean, false),
    share_name = left(coalesce(nullif(btrim(p->>'share_name'), ''), share_name), 100),
    share_phone = left(coalesce(nullif(btrim(p->>'share_phone'), ''), share_phone), 40)
    where trip_id = t.id and member_id = me;
  -- Both sides finish before the match is confirmed; contact details then appear for both at once.
  if not exists (select 1 from jsonb_array_elements(public.d2p_trip_checklist(t, t.requester) || public.d2p_trip_checklist(t, t.companion)) i
      where not (i->>'done')::boolean) then
    update public.d2p_trips set status = 'confirmed', step = 9 where id = t.id;
    perform public.d2p_notify(t.requester, 'Safety check complete. Contact details are now shown.', '/dashboard/landra');
    perform public.d2p_notify(t.companion, 'Safety check complete. Contact details are now shown.', '/dashboard/landra');
  end if;
end $$;

create function public.d2p_trip_day(trip uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; other uuid; who_name text;
begin
  select * into t from public.d2p_trips where id = trip and status in ('confirmed', 'completed') and (requester = me or companion = me) for update;
  if t.id is null then raise exception 'D2P: Trip not found.'; end if;
  other := case when t.requester = me then t.companion else t.requester end;
  who_name := public.d2p_short_name((public.d2p_profile(me)).display_name);
  if action = 'thanks' then perform public.d2p_notify(other, who_name || ' says thanks', '/dashboard/landra');
  elsif t.status <> 'confirmed' then raise exception 'D2P: This trip is complete.';
  elsif action = 'met' then update public.d2p_trips set met_at = coalesce(met_at, now()) where id = t.id;
    perform public.d2p_notify(other, who_name || ' marked: they met', '/dashboard/landra');
  elsif action = 'late' then perform public.d2p_notify(other, who_name || ' is running late', '/dashboard/landra');
  elsif action = 'sos' then perform public.d2p_notify(other, who_name || ' pressed SOS. Call them now.', '/dashboard/landra');
  elsif action = 'switch' then
    if t.switch_requested_by is not null and t.switch_requested_by <> me then
      update public.d2p_trips set main_point = case main_point when 'airport' then 'city' else 'airport' end, switch_requested_by = null where id = t.id;
      perform public.d2p_notify(other, 'Both confirmed: the meeting point has switched', '/dashboard/landra');
    else
      update public.d2p_trips set switch_requested_by = me where id = t.id;
      perform public.d2p_notify(other, who_name || ' asks to switch the meeting point. Confirm to switch.', '/dashboard/landra');
    end if;
  elsif action = 'complete' then
    update public.d2p_trips set requester_done = requester_done or t.requester = me, companion_done = companion_done or t.companion = me where id = t.id;
    update public.d2p_trips set status = 'completed', step = 10, closed_at = now() where id = t.id and requester_done and companion_done;
    if found then
      -- Only one completed trip ever counts toward the 100 points.
      perform public.d2p_award(t.requester, 'trip', 'once', 20);
      perform public.d2p_award(t.companion, 'trip', 'once', 20);
    end if;
    perform public.d2p_notify(other, who_name || ' confirmed the trip is complete', '/dashboard/landra');
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

create function public.d2p_trip_view(t public.d2p_trips, me uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare other uuid := case when t.requester = me then t.companion else t.requester end;
begin
  return to_jsonb(t) || jsonb_build_object(
    'isRequester', t.requester = me,
    'partner', case when other is not null then public.d2p_card(other, me) end,
    'myChecks', case when t.companion is not null then public.d2p_trip_checklist(t, me) end,
    'theirChecks', case when t.companion is not null then public.d2p_trip_checklist(t, other) end,
    'agreement', (select to_jsonb(c) - 'trip_id' - 'member_id' from public.d2p_trip_checks c where c.trip_id = t.id and c.member_id = me),
    'contact', case when t.status in ('confirmed', 'completed') then public.d2p_contact(other) end,
    'offers', case when t.requester = me and t.status in ('open', 'paused') then
      (select coalesce(jsonb_agg(jsonb_build_object('member', public.d2p_card(o.helper, me), 'luggage', o.luggage,
          'fits', o.luggage = 'yes' and o.bag_capacity >= coalesce((select n.checked_bags + n.carry_on from public.d2p_trip_needs n where n.trip_id = t.id), 0),
          'share_name', o.share_name, 'share_phone', o.share_phone) order by o.created_at), '[]')
       from public.d2p_trip_offers o where o.trip_id = t.id and not public.d2p_blocked(me, o.helper)) end);
end $$;

create function public.d2p_landra_state() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  perform public.d2p_housekeeping(me);
  return jsonb_build_object(
    'teamOn', public.d2p_team_on(),
    'canHelp', public.d2p_can_help(me),
    -- Own trip: the active one, or one finished in the last 30 days.
    'trip', (select public.d2p_trip_view(t, me) from public.d2p_trips t where t.requester = me
      and (t.status not in ('completed', 'cancelled') or (t.status = 'completed' and t.closed_at > now() - interval '30 days'))
      order by (t.status not in ('completed', 'cancelled')) desc, t.created_at desc limit 1),
    'helping', (select coalesce(jsonb_agg(public.d2p_trip_view(t, me) order by t.created_at desc), '[]') from public.d2p_trips t
      where t.companion = me and (t.status in ('matched', 'confirmed') or (t.status = 'completed' and t.closed_at > now() - interval '30 days'))
        and not public.d2p_blocked(me, t.requester)),
    -- The board shows the trip summary only. Needs, bags and child counts are not visible yet.
    'board', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'airport', t.airport, 'who', t.who, 'arrival', t.arrival_date,
        'window', t.meeting_window, 'help', t.help_kind, 'care', t.care_level, 'member', public.d2p_card(t.requester, me),
        'offered', exists (select 1 from public.d2p_trip_offers o where o.trip_id = t.id and o.helper = me)) order by t.sent_at), '[]')
      from public.d2p_trips t where public.d2p_trip_visible(t, me)));
end $$;

-- ---------------------------------------------------------------------------
-- 9. Execution rights: nothing by default, then only the member entry points
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'd2p\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname = any (array['d2p_me','d2p_save_profile','d2p_link_identity','d2p_read_notifications','d2p_claim_referral',
      'd2p_eyewee_settings','d2p_eyewee_use','d2p_people','d2p_connect','d2p_connection_action','d2p_endorse','d2p_block','d2p_report',
      'd2p_network','d2p_say_hello','d2p_widen','d2p_hello_action','d2p_answer_hello','d2p_hello_state','d2p_session_action',
      'd2p_trip_save','d2p_trip_request','d2p_trip_offer','d2p_trip_choose','d2p_trip_needs_view','d2p_trip_check','d2p_trip_day',
      'd2p_landra_state'])
    then execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname = 'd2p_public_page' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
