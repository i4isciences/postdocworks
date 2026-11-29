-- Landra, built to the step-by-step design of October 22, 2026 (decisions locked October 20).
-- Apply after 202611290008_peerhello_push.sql, with the matching app code. Safe to run again.
--
-- Airports, approved meeting points, walkthroughs, the safety video, the responsibility page and the help-line
-- check are data the team enters. Everything seeded here is a marked placeholder, and Landra cannot be switched
-- on while any of it is still a placeholder (select * from public.d2p_landra_blockers();).

-- ---------------------------------------------------------------------------
-- 1. The team's data
-- ---------------------------------------------------------------------------
create table if not exists public.d2p_airports (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,                       -- "Chicago O'Hare (ORD)"
  short_name text not null,                 -- "Chicago (ORD)"
  city text not null,
  state_province text not null,
  country text not null,
  timezone text not null,
  emergency_number text not null,
  arrival boolean not null default false,   -- trips can arrive here
  transit boolean not null default false,
  departure boolean not null default false,
  active boolean not null default true,
  position integer not null default 0
);
-- "Launch airports: ORD and STL (arrival, transit), DEL (departure). Mumbai later."
insert into public.d2p_airports (code, name, short_name, city, state_province, country, timezone, emergency_number, arrival, transit, departure, position) values
  ('ORD', 'Chicago O''Hare (ORD)', 'Chicago (ORD)', 'Chicago', 'Illinois', 'United States', 'America/Chicago', '911', true, true, false, 1),
  ('STL', 'St. Louis (STL)', 'St. Louis (STL)', 'St. Louis', 'Missouri', 'United States', 'America/Chicago', '911', true, true, false, 2),
  ('DEL', 'Delhi (DEL)', 'Delhi (DEL)', 'Delhi', 'Delhi', 'India', 'Asia/Kolkata', '112', false, false, true, 3)
on conflict (code) do nothing;

create table if not exists public.d2p_meeting_points (
  id uuid primary key default gen_random_uuid(),
  airport text not null references public.d2p_airports(code),
  kind text not null check (kind in ('airport', 'city')),
  label text not null check (char_length(label) between 3 and 200),
  terminal text not null default '',
  approved boolean not null default false,
  is_placeholder boolean not null default true,
  position integer not null default 0,
  unique (airport, kind, label)
);
insert into public.d2p_meeting_points (airport, kind, label, terminal, approved, is_placeholder) values
  ('ORD', 'airport', 'ORD Terminal 5 arrivals, door 3', 'Terminal 5', true, true),
  ('ORD', 'city', 'Rosemont hotel lobby', '', true, true),
  ('STL', 'airport', 'STL arrivals meeting point (placeholder)', '', true, true),
  ('STL', 'city', 'City point near STL (placeholder)', '', true, true)
on conflict (airport, kind, label) do nothing;

create table if not exists public.d2p_walkthroughs (
  airport text not null references public.d2p_airports(code),
  stage text not null check (stage in ('departure', 'transit', 'landing')),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),  -- [{"text": "..."}]
  map_image_url text not null default '' check (map_image_url = '' or map_image_url ~ '^(https://|/)[^[:space:]]+$'),
  source text not null default '',          -- the official airport map it was built from
  last_checked date,
  is_placeholder boolean not null default true,
  primary key (airport, stage)
);
insert into public.d2p_walkthroughs (airport, stage, steps) values ('ORD', 'landing', '[
  {"text": "Leave the aircraft, follow signs to the terminal"},
  {"text": "Walk to passport control (no photos, no video)"},
  {"text": "Baggage claim: find the carousel from the screen"},
  {"text": "Carts and porters: where to find them"},
  {"text": "Arrivals door 3: your meeting point"}]')
on conflict (airport, stage) do nothing;

create table if not exists public.d2p_landra_content (
  one boolean primary key default true check (one),
  video_url text not null default '' check (video_url = '' or video_url ~ '^(https://|/)[^[:space:]]+$'),
  captions_en_url text not null default '' check (captions_en_url = '' or captions_en_url ~ '^(https://|/)[^[:space:]]+$'),
  captions_hi_url text not null default '' check (captions_hi_url = '' or captions_hi_url ~ '^(https://|/)[^[:space:]]+$'),
  video_version text not null default 'v1',               -- raise it when the video changes: everyone watches again
  responsibility_text text not null default 'PLACEHOLDER: counsel has not written the responsibility page yet.',
  responsibility_version text not null default 'v1',      -- raise it when the wording changes: everyone accepts again
  counsel_approved_on date,
  insurer_confirmed_on date,
  help_lines_verified_on date,                            -- a licensed reviewer re-verifies every help line
  help_lines_verified_by text not null default '',
  strong_airport_main boolean not null default true,      -- still the owner's open choice
  state_after_hours integer not null default 24 check (state_after_hours >= 0),
  wide_after_hours integer not null default 48 check (wide_after_hours >= 0),
  first_trips_reviewed integer not null default 25 check (first_trips_reviewed >= 0)
);
insert into public.d2p_landra_content (one) values (true) on conflict do nothing;

do $$ declare t text; begin
  foreach t in array array['d2p_airports', 'd2p_meeting_points', 'd2p_walkthroughs', 'd2p_landra_content'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Trip records
-- ---------------------------------------------------------------------------
alter table public.d2p_trips
  add column if not exists arrival_time time,
  add column if not exists flight_status text not null default '' check (flight_status in ('', 'on_time', 'delayed', 'landed')),
  add column if not exists flight_status_at timestamptz,
  add column if not exists flight_status_by uuid,
  add column if not exists insurance_requested_at timestamptz,
  add column if not exists needs_reminded_at timestamptz,
  add column if not exists needs_deleted_at timestamptz,
  add column if not exists needs_team_review boolean not null default false,
  add column if not exists team_reviewed_at timestamptz,
  add column if not exists requester_scored boolean not null default false,
  add column if not exists companion_scored boolean not null default false;
alter table public.d2p_trips drop constraint if exists d2p_trips_airport_check;
alter table public.d2p_trips drop constraint if exists d2p_trips_airport_fk;
alter table public.d2p_trips add constraint d2p_trips_airport_fk foreign key (airport) references public.d2p_airports(code);

alter table public.d2p_trip_checks
  add column if not exists video_version text not null default '',
  add column if not exists responsibility_version text not null default '',
  add column if not exists bag_checklist jsonb not null default '{}'::jsonb;

create table if not exists public.d2p_trip_events (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.d2p_trips(id) on delete cascade,
  member_id uuid references public.doc2postdoc_profiles(id) on delete set null,
  kind text not null,
  at timestamptz not null default now()
);
alter table public.d2p_trip_events enable row level security;
revoke all on public.d2p_trip_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------
create or replace function public.d2p_airport_today(code text) returns date language sql stable security definer set search_path = public as
$$ select (now() at time zone coalesce((select a.timezone from public.d2p_airports a where a.code = d2p_airport_today.code), 'UTC'))::date $$;

-- A version that only counts once the real thing has been published.
create or replace function public.d2p_video_version() returns text language sql stable security definer set search_path = public as $$
  select case when video_url <> '' and captions_en_url <> '' and captions_hi_url <> '' then video_version else 'placeholder' end
  from public.d2p_landra_content
$$;
create or replace function public.d2p_responsibility_version() returns text language sql stable security definer set search_path = public as $$
  select case when counsel_approved_on is not null and insurer_confirmed_on is not null then responsibility_version else 'placeholder' end
  from public.d2p_landra_content
$$;

-- What is still open. Landra cannot be switched on until this returns nothing.
create or replace function public.d2p_landra_blockers() returns setof text language sql stable security definer set search_path = public as $$
  select 'Safety video with English and Hindi captions has not been added' where public.d2p_video_version() = 'placeholder'
  union all select 'Counsel has not written and approved the responsibility page' from public.d2p_landra_content where counsel_approved_on is null
  union all select 'The insurer has not confirmed the responsibility page' from public.d2p_landra_content where insurer_confirmed_on is null
  union all select 'A licensed reviewer has not re-verified the help lines' from public.d2p_landra_content where help_lines_verified_on is null or btrim(help_lines_verified_by) = ''
  union all select a.code || ': no real approved ' || k.kind || ' meeting point'
    from public.d2p_airports a cross join (values ('airport'), ('city')) k(kind)
    where a.active and a.arrival and not exists (select 1 from public.d2p_meeting_points p
      where p.airport = a.code and p.kind = k.kind and p.approved and not p.is_placeholder)
  union all select a.code || ': no real landing walkthrough checked in the last 6 months'
    from public.d2p_airports a where a.active and a.arrival and not exists (select 1 from public.d2p_walkthroughs w
      where w.airport = a.code and w.stage = 'landing' and not w.is_placeholder and w.last_checked > current_date - interval '6 months')
$$;

create or replace function public.d2p_guard_landra_flag() returns trigger language plpgsql security definer set search_path = public as $$
declare open_items text;
begin
  if new.name = 'landra' and new.enabled then
    select string_agg(b, '; ') into open_items from public.d2p_landra_blockers() b;
    if open_items is not null then raise exception 'Landra cannot be switched on yet: %', open_items; end if;
  end if;
  return new;
end $$;
drop trigger if exists d2p_guard_landra_flag on public.d2p_flags;
create trigger d2p_guard_landra_flag before insert or update on public.d2p_flags for each row execute function public.d2p_guard_landra_flag();

-- Free text that other people can read before the safety check must not carry contact details.
create or replace function public.d2p_has_contact(value text) returns boolean language sql immutable as
$$ select coalesce(value ~ '@' or value ~ '([0-9][ ().+-]{0,2}){9,}' or value ~* '(https?://|www\.)', false) $$;

create or replace function public.d2p_trip_strong(trip uuid) returns text language sql stable security definer set search_path = public as $$
  select public.d2p_care(t.who, t.special_needs or exists (select 1 from public.d2p_trip_needs n
    where n.trip_id = t.id and (n.wheelchair or n.walks_slowly or n.special_food)))
  from public.d2p_trips t where t.id = trip
$$;

create or replace function public.d2p_point_ok(code text, point_kind text, value text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.d2p_meeting_points p where p.airport = code and p.kind = point_kind and p.label = value and p.approved)
$$;

-- "Last minute (under 72 hours)", measured at the arrival airport; offered only while the team is on.
create or replace function public.d2p_check_last_minute(code text, day date, at_time time) returns void
language plpgsql stable security definer set search_path = public as $$
declare lands timestamptz;
begin
  if not public.d2p_team_on() then raise exception 'D2P: Last minute is offered only while our team is on.'; end if;
  if day is null or at_time is null then raise exception 'D2P: Add the arrival date and time.'; end if;
  select (day + at_time) at time zone a.timezone into lands from public.d2p_airports a where a.code = d2p_check_last_minute.code;
  if lands > now() + interval '72 hours' or lands < now() - interval '6 hours' then
    raise exception 'D2P: Last minute means arriving within 72 hours.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Steps 1 to 4: the draft
-- ---------------------------------------------------------------------------
create or replace function public.d2p_trip_save(step_no integer, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; tid uuid; day date; latest date; at_time time; apt text; kids integer;
  c public.d2p_landra_content; window_text text; onward_text text; flight text; main text;
begin
  select * into c from public.d2p_landra_content;
  select * into t from public.d2p_trips where requester = me and status not in ('completed', 'cancelled') for update;
  if t.id is not null and t.status <> 'draft' then raise exception 'D2P: Edit the request before changing it.'; end if;

  if step_no = 1 then
    apt := p->>'airport';
    if coalesce(p->>'who', '') not in ('myself', 'family', 'family_children', 'parents') then raise exception 'D2P: Choose who is travelling.'; end if;
    if coalesce(p->>'when_kind', '') not in ('fixed', 'range', 'last_minute', 'planning') then raise exception 'D2P: Choose when.'; end if;
    if coalesce(p->>'where_kind', '') not in ('fixed', 'flexible', 'layover', 'airline') then raise exception 'D2P: Choose where.'; end if;
    if not exists (select 1 from public.d2p_airports a where a.code = apt and a.active and a.arrival) then
      raise exception 'D2P: Choose an arrival airport from the list.';
    end if;
    day := nullif(p->>'arrival_date', '')::date;
    latest := case when p->>'when_kind' = 'range' then nullif(p->>'arrival_date_end', '')::date end;
    at_time := nullif(p->>'arrival_time', '')::time;
    if p->>'when_kind' <> 'planning' and day is null then raise exception 'D2P: Add the arrival date.'; end if;
    if day < public.d2p_airport_today(apt) then raise exception 'D2P: The arrival date is in the past.'; end if;
    if p->>'when_kind' = 'range' and (latest is null or latest < day) then raise exception 'D2P: Add the latest date of your range.'; end if;
    if p->>'when_kind' = 'last_minute' then perform public.d2p_check_last_minute(apt, day, at_time); end if;
    if t.id is null then
      insert into public.d2p_trips (requester, who, when_kind, where_kind, airport)
        values (me, p->>'who', p->>'when_kind', p->>'where_kind', apt) returning * into t;
    end if;
    update public.d2p_trips set who = p->>'who', when_kind = p->>'when_kind', where_kind = p->>'where_kind', airport = apt,
      special_needs = coalesce((p->>'special_needs')::boolean, false), arrival_date = day, arrival_date_end = latest, arrival_time = at_time,
      meet_airport = case when airport = apt then meet_airport else '' end,
      meet_city = case when airport = apt then meet_city else '' end,
      step = case when airport = apt then greatest(least(step, 4), 2) else 2 end
      where id = t.id;
    -- children can only be counted on a family-with-children trip
    if p->>'who' <> 'family_children' then
      update public.d2p_trip_needs set children_under_5 = 0, children_5_12 = 0, children_13_17 = 0 where trip_id = t.id;
    end if;
    update public.d2p_trips set care_level = public.d2p_trip_strong(t.id) where id = t.id;
    update public.d2p_trips set main_point = 'airport' where id = t.id and care_level = 'strong' and c.strong_airport_main;
    return t.id;
  end if;

  if t.id is null or step_no > greatest(t.step, 2) then raise exception 'D2P: Finish the earlier steps first.'; end if;
  tid := t.id;

  if step_no = 2 then
    kids := coalesce((p->>'children_under_5')::integer, 0) + coalesce((p->>'children_5_12')::integer, 0) + coalesce((p->>'children_13_17')::integer, 0);
    if t.who = 'family_children' and kids < 1 then raise exception 'D2P: Add how many children are travelling, by age band.'; end if;
    if coalesce((p->>'checked_bags')::integer, 0) not between 0 and 20 or coalesce((p->>'carry_on')::integer, 0) not between 0 and 20 then
      raise exception 'D2P: Bag counts must be between 0 and 20.';
    end if;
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
    -- bags alone never make a trip Strong
    update public.d2p_trips set care_level = public.d2p_trip_strong(tid), step = greatest(step, 3), needs_deleted_at = null where id = tid;
    update public.d2p_trips set main_point = 'airport' where id = tid and care_level = 'strong' and c.strong_airport_main;

  elsif step_no = 3 then
    if not (coalesce((p->>'stays_responsible')::boolean, false) and coalesce((p->>'responsibility')::boolean, false)
      and coalesce((p->>'video')::boolean, false) and (t.who <> 'parents' or coalesce((p->>'parent_agrees')::boolean, false))) then
      raise exception 'D2P: Everyone watches the video and agrees before any match.';
    end if;
    insert into public.d2p_trip_checks (trip_id, member_id) values (tid, me) on conflict do nothing;
    update public.d2p_trip_checks set parent_agrees = coalesce((p->>'parent_agrees')::boolean, false),
      stays_responsible = true, responsibility = true, video = true,
      video_version = public.d2p_video_version(), responsibility_version = public.d2p_responsibility_version()
      where trip_id = tid and member_id = me;
    update public.d2p_trips set step = greatest(step, 4) where id = tid;

  elsif step_no = 4 then
    if not public.d2p_point_ok(t.airport, 'airport', p->>'meet_airport') or not public.d2p_point_ok(t.airport, 'city', p->>'meet_city') then
      raise exception 'D2P: Choose both meeting points from the approved list.';
    end if;
    window_text := btrim(coalesce(p->>'meeting_window', ''));
    onward_text := btrim(coalesce(p->>'onward', ''));
    flight := upper(btrim(coalesce(p->>'flight_no', '')));
    if window_text = '' then raise exception 'D2P: Add the meeting window.'; end if;
    if public.d2p_has_contact(window_text) or public.d2p_has_contact(onward_text) then
      raise exception 'D2P: Leave phone numbers, emails and links out. Contact details are shared only after the safety check.';
    end if;
    if flight <> '' and flight !~ '^[A-Z0-9]{2,3} ?[0-9]{1,4}[A-Z]?$' then raise exception 'D2P: Enter the flight number like AI 127.'; end if;
    if coalesce(p->>'help_kind', 'pickup') not in ('pickup', 'travel') then raise exception 'D2P: Choose pickup or travel.'; end if;
    main := case when t.care_level = 'strong' and c.strong_airport_main then 'airport'
      when p->>'main_point' = 'city' then 'city' else 'airport' end;
    update public.d2p_trips set meet_airport = p->>'meet_airport', meet_city = p->>'meet_city', main_point = main,
      meeting_window = left(window_text, 100), help_kind = coalesce(p->>'help_kind', 'pickup'),
      onward = left(onward_text, 200), flight_no = left(flight, 10), step = greatest(step, 5)
      where id = tid;
  else raise exception 'D2P: Unknown step.';
  end if;
  return tid;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Step 5: send, edit, pause, resume, cancel; who can see a request
-- ---------------------------------------------------------------------------
create or replace function public.d2p_tell_offerers(trip uuid, message text) returns void language sql security definer set search_path = public as $$
  insert into public.d2p_notifications (member_id, title, href)
  select o.helper, message, '/dashboard/landra' from public.d2p_trip_offers o where o.trip_id = trip and o.status = 'offered'
$$;

create or replace function public.d2p_trip_request(trip uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips := public.d2p_my_trip(trip); ch public.d2p_trip_checks;
begin
  if action in ('send', 'resume') then
    if not public.d2p_open('landra') then raise exception 'D2P: Landra is switched off until launch. Your draft is saved.'; end if;
    if (action = 'send' and t.status <> 'draft') or (action = 'resume' and t.status <> 'paused') then
      raise exception 'D2P: That action is not available.';
    end if;
    if t.when_kind = 'planning' or t.arrival_date is null then
      raise exception 'D2P: You are still planning. Choose your dates in step 1 before sending.';
    end if;
    if action = 'send' and t.step < 5 then raise exception 'D2P: Save your pickup details first.'; end if;
    if coalesce(t.arrival_date_end, t.arrival_date) < public.d2p_airport_today(t.airport) then raise exception 'D2P: The arrival date is in the past.'; end if;
    if t.when_kind = 'last_minute' then perform public.d2p_check_last_minute(t.airport, t.arrival_date, t.arrival_time); end if;
    select * into ch from public.d2p_trip_checks x where x.trip_id = t.id and x.member_id = t.requester;
    if ch.trip_id is null or not (ch.video and ch.responsibility and ch.stays_responsible and (t.who <> 'parents' or ch.parent_agrees))
      or ch.video_version <> public.d2p_video_version() or ch.responsibility_version <> public.d2p_responsibility_version() then
      raise exception 'D2P: Finish the agreement step first.';
    end if;
    if not public.d2p_point_ok(t.airport, 'airport', t.meet_airport) or not public.d2p_point_ok(t.airport, 'city', t.meet_city) then
      raise exception 'D2P: Choose both meeting points again from the approved list.';
    end if;
    update public.d2p_trips set status = 'open', step = 5, sent_at = case when action = 'send' then now() else sent_at end where id = t.id;
    update public.d2p_trips set step = 6 where id = t.id and exists (select 1 from public.d2p_trip_offers o where o.trip_id = t.id);
  elsif action = 'edit' and t.status in ('open', 'paused') then
    perform public.d2p_tell_offerers(t.id, 'A family changed their Landra request, so your offer was cleared. Thank you for offering.');
    delete from public.d2p_trip_offers o where o.trip_id = t.id;
    update public.d2p_trips set status = 'draft', sent_at = null, step = 4 where id = t.id;
  elsif action = 'pause' and t.status = 'open' then update public.d2p_trips set status = 'paused' where id = t.id;
  -- "Member can still cancel before pickup."
  elsif action = 'cancel' and t.status not in ('completed', 'cancelled') and t.met_at is null then
    if t.status in ('open', 'paused') then
      perform public.d2p_tell_offerers(t.id, 'A family cancelled their Landra request. Thank you for offering.');
    end if;
    update public.d2p_trips set status = 'cancelled', closed_at = now() where id = t.id;
    if t.companion is not null then perform public.d2p_notify(t.companion, 'A trip you were helping with was cancelled', '/dashboard/landra'); end if;
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

-- "Only verified members in reach see it: city, then state, then wider. Last-minute trips go to helpers active in
-- the last 14 days." Helpers are ORCID-verified with an institutional email.
create or replace function public.d2p_trip_visible(t public.d2p_trips, p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select t.status = 'open' and t.requester <> p and public.d2p_can_help(p) and not public.d2p_blocked(t.requester, p)
    and coalesce(t.arrival_date_end, t.arrival_date) >= public.d2p_airport_today(t.airport)
    and exists (select 1 from public.doc2postdoc_profiles m join public.d2p_airports a on a.code = t.airport, public.d2p_landra_content c
      where m.id = p
        and (t.when_kind <> 'last_minute' or m.last_active_at > now() - interval '14 days')
        and ((public.d2p_same(m.city, a.city) and public.d2p_same(m.country, a.country))
          or (t.sent_at <= now() - make_interval(hours => c.state_after_hours)
            and public.d2p_same(m.state_province, a.state_province) and public.d2p_same(m.country, a.country))
          or t.sent_at <= now() - make_interval(hours => c.wide_after_hours)))
$$;

-- ---------------------------------------------------------------------------
-- 6. Steps 6 and 7: offers and the choice
-- ---------------------------------------------------------------------------
create or replace function public.d2p_trip_offer(trip uuid, luggage text, capacity integer, share_name text, share_phone text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; fresh boolean;
begin
  select * into t from public.d2p_trips x where x.id = trip for update;
  if t.id is null or not public.d2p_trip_visible(t, me) then raise exception 'D2P: Only ORCID-verified members with an institutional email, in reach, can offer.'; end if;
  if coalesce(luggage, '') not in ('yes', 'carry_on', 'no') or coalesce(capacity, 0) not between 0 and 20 then raise exception 'D2P: Check your luggage answer.'; end if;
  if char_length(btrim(coalesce(share_name, ''))) < 2 or btrim(coalesce(share_phone, '')) !~ '^\+?[0-9][0-9 ().-]{6,22}$' then
    raise exception 'D2P: Add your trip-share contact: a name and a phone number with country code.';
  end if;
  fresh := not exists (select 1 from public.d2p_trip_offers o where o.trip_id = trip and o.helper = me);
  if fresh and not public.d2p_rate_hit('offer:' || me, 20, 86400) then raise exception 'D2P: You have made many offers today. Please try again tomorrow.'; end if;
  insert into public.d2p_trip_offers (trip_id, helper, luggage, bag_capacity, share_name, share_phone)
    values (trip, me, luggage, case when luggage = 'no' then 0 else coalesce(capacity, 0) end, left(btrim(share_name), 100), left(btrim(share_phone), 40))
    on conflict (trip_id, helper) do update set luggage = excluded.luggage, bag_capacity = excluded.bag_capacity,
      share_name = excluded.share_name, share_phone = excluded.share_phone, status = 'offered';
  update public.d2p_trips set step = 6 where id = trip;
  if fresh then perform public.d2p_notify(t.requester, 'A new Landra offer is in', '/dashboard/landra'); end if;
end $$;

create or replace function public.d2p_trip_choose(trip uuid, helper uuid) returns void language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips := public.d2p_my_trip(trip); o public.d2p_trip_offers; review boolean;
begin
  if t.status <> 'open' then raise exception 'D2P: This request is not waiting for offers.'; end if;
  if coalesce(t.arrival_date_end, t.arrival_date) < public.d2p_airport_today(t.airport) then raise exception 'D2P: The arrival date is in the past.'; end if;
  select * into o from public.d2p_trip_offers x where x.trip_id = t.id and x.helper = d2p_trip_choose.helper;
  if o.helper is null or not public.d2p_can_help(o.helper) or public.d2p_blocked(t.requester, o.helper) then raise exception 'D2P: That offer is not available.'; end if;
  -- "Ran reviews the first trips by hand."
  review := (select count(*) from public.d2p_trips x where x.needs_team_review) < (select first_trips_reviewed from public.d2p_landra_content);
  update public.d2p_trips set companion = o.helper, status = 'matched', step = 8, needs_team_review = needs_team_review or review where id = t.id;
  update public.d2p_trip_offers x set status = case when x.helper = o.helper then 'chosen' else 'declined' end where x.trip_id = t.id;
  insert into public.d2p_trip_checks (trip_id, member_id, share_name, share_phone) values (t.id, o.helper, o.share_name, o.share_phone)
    on conflict (trip_id, member_id) do update set share_name = excluded.share_name, share_phone = excluded.share_phone;
  insert into public.d2p_notifications (member_id, title, href)
    select x.helper, case when x.status = 'chosen' then 'You were chosen as a Landra companion. Finish the safety check.'
      else 'Thank you for offering to help. The family chose another companion this time.' end, '/dashboard/landra'
    from public.d2p_trip_offers x where x.trip_id = t.id;
end $$;

-- A helper can take an offer back; a chosen companion can step back before the pickup. The family is told, and the
-- companion loses access to the needs at once.
create or replace function public.d2p_trip_withdraw(trip uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips;
begin
  select * into t from public.d2p_trips x where x.id = trip for update;
  if t.id is not null and t.companion = me and t.status in ('matched', 'confirmed') and t.met_at is null then
    delete from public.d2p_trip_checks x where x.trip_id = t.id and x.member_id = me;
    delete from public.d2p_trip_offers x where x.trip_id = t.id;
    update public.d2p_trip_checks set point_confirmed = false where trip_id = t.id;
    update public.d2p_trips set companion = null, status = 'open', step = 5, switch_requested_by = null,
      requester_done = false, companion_done = false where id = t.id;
    perform public.d2p_notify(t.requester, 'Your Landra companion can no longer help. Your request is open again.', '/dashboard/landra');
  elsif t.id is not null and t.status in ('open', 'paused') and exists (select 1 from public.d2p_trip_offers o where o.trip_id = t.id and o.helper = me) then
    delete from public.d2p_trip_offers o where o.trip_id = t.id and o.helper = me;
    update public.d2p_trips set step = 5 where id = t.id and not exists (select 1 from public.d2p_trip_offers o where o.trip_id = t.id);
  else raise exception 'D2P: That action is not available.';
  end if;
end $$;

-- The locked tier: the family, and the chosen companion only while the trip is on. Every companion look is logged.
create or replace function public.d2p_trip_needs_view(trip uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; result jsonb;
begin
  select * into t from public.d2p_trips x where x.id = trip;
  if t.id is null or not (t.requester = me or (t.companion = me and t.status in ('matched', 'confirmed') and not public.d2p_blocked(t.requester, me))) then
    raise exception 'D2P: These details are locked.';
  end if;
  select to_jsonb(n) - 'trip_id' into result from public.d2p_trip_needs n where n.trip_id = trip;
  if t.companion = me and result is not null then insert into public.d2p_needs_reads (trip_id, reader) values (trip, me); end if;
  return result;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Step 8: the safety check
-- ---------------------------------------------------------------------------
create or replace function public.d2p_trip_checklist(t public.d2p_trips, p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.d2p_trip_checks; items jsonb;
begin
  select * into c from public.d2p_trip_checks x where x.trip_id = t.id and x.member_id = p;
  items := jsonb_build_array(jsonb_build_object('key', 'orcid', 'label', 'ORCID-verified', 'done', public.d2p_verified(p)));
  if p <> t.requester then items := items || jsonb_build_object('key', 'email', 'label', 'Institutional email', 'done', public.d2p_institutional(p)); end if;
  items := items || jsonb_build_object('key', 'video', 'label', 'Safety video watched',
      'done', coalesce(c.video and c.video_version = public.d2p_video_version(), false))
    || jsonb_build_object('key', 'responsibility', 'label', 'Responsibility page accepted',
      'done', coalesce(c.responsibility and c.responsibility_version = public.d2p_responsibility_version(), false));
  if p = t.requester and t.care_level = 'strong' then
    items := items || jsonb_build_object('key', 'insurance', 'label', 'Insurance proof verified',
      'done', exists (select 1 from public.d2p_insurance i where i.member_id = p and i.expires_on >= coalesce(t.arrival_date_end, t.arrival_date, current_date)));
  end if;
  items := items || jsonb_build_object('key', 'share', 'label', 'Trip-share contact added', 'done', coalesce(c.share_name <> '' and c.share_phone <> '', false));
  if p = t.requester then items := items || jsonb_build_object('key', 'point', 'label', 'Meeting point confirmed', 'done', coalesce(c.point_confirmed, false)); end if;
  return items;
end $$;

-- "Both sides must finish before the match is confirmed." Contacts then appear for both at the same moment.
create or replace function public.d2p_trip_evaluate(trip uuid) returns void language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips;
begin
  select * into t from public.d2p_trips x where x.id = trip and x.status = 'matched' for update;
  if t.id is null or t.companion is null or public.d2p_blocked(t.requester, t.companion) then return; end if;
  if not exists (select 1 from jsonb_array_elements(public.d2p_trip_checklist(t, t.requester) || public.d2p_trip_checklist(t, t.companion)) i
      where not (i->>'done')::boolean) then
    update public.d2p_trips set status = 'confirmed', step = 9 where id = t.id;
    perform public.d2p_notify(t.requester, 'Safety check complete. Contact details are now shown.', '/dashboard/landra');
    perform public.d2p_notify(t.companion, 'Safety check complete. Contact details are now shown.', '/dashboard/landra');
  end if;
end $$;

create or replace function public.d2p_trip_check(trip uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; new_name text := btrim(coalesce(p->>'share_name', '')); new_phone text := btrim(coalesce(p->>'share_phone', ''));
begin
  select * into t from public.d2p_trips x where x.id = trip and x.status = 'matched' and (x.requester = me or x.companion = me) for update;
  if t.id is null then raise exception 'D2P: Trip not found.'; end if;
  if (new_name <> '' or new_phone <> '') and (char_length(new_name) < 2 or new_phone !~ '^\+?[0-9][0-9 ().-]{6,22}$') then
    raise exception 'D2P: Add your trip-share contact: a name and a phone number with country code.';
  end if;
  insert into public.d2p_trip_checks (trip_id, member_id) values (t.id, me) on conflict do nothing;
  update public.d2p_trip_checks x set
    video = x.video or coalesce((p->>'video')::boolean, false),
    video_version = case when coalesce((p->>'video')::boolean, false) then public.d2p_video_version() else x.video_version end,
    responsibility = x.responsibility or coalesce((p->>'responsibility')::boolean, false),
    responsibility_version = case when coalesce((p->>'responsibility')::boolean, false) then public.d2p_responsibility_version() else x.responsibility_version end,
    point_confirmed = x.point_confirmed or (t.requester = me and coalesce((p->>'point')::boolean, false)),
    share_name = case when new_name <> '' then left(new_name, 100) else x.share_name end,
    share_phone = case when new_phone <> '' then left(new_phone, 40) else x.share_phone end
    where x.trip_id = t.id and x.member_id = me;
  perform public.d2p_trip_evaluate(t.id);
end $$;

-- Insurance is checked by hand. Only "verified" and the expiry date are ever stored, never the document.
create or replace function public.d2p_trip_insurance_request(trip uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare t public.d2p_trips := public.d2p_my_trip(trip);
begin
  if t.care_level <> 'strong' or t.status in ('completed', 'cancelled') then raise exception 'D2P: This trip does not need an insurance check.'; end if;
  if t.insurance_requested_at is not null and t.insurance_requested_at > now() - interval '3 days' then return false; end if;
  update public.d2p_trips set insurance_requested_at = now() where id = t.id;
  return true;
end $$;

-- Team only (run in the SQL editor): select public.d2p_team_verify_insurance('member@uni.edu', date '2027-06-30');
create or replace function public.d2p_team_verify_insurance(address text, expires_on date) returns void language plpgsql security definer set search_path = public as $$
declare member uuid; t record;
begin
  select u.id into member from auth.users u where lower(u.email) = lower(btrim(address));
  if member is null then raise exception 'No member with that email address.'; end if;
  if expires_on < current_date then raise exception 'That policy has already expired.'; end if;
  insert into public.d2p_insurance as i (member_id, expires_on) values (member, d2p_team_verify_insurance.expires_on)
    on conflict (member_id) do update set expires_on = excluded.expires_on;
  perform public.d2p_notify(member, 'Your insurance check is complete', '/dashboard/landra');
  for t in select x.id from public.d2p_trips x where x.requester = member and x.status = 'matched' loop
    perform public.d2p_trip_evaluate(t.id);
  end loop;
end $$;

-- Team only: select public.d2p_team_review_trip('<trip id>');
create or replace function public.d2p_team_review_trip(trip uuid) returns void language sql security definer set search_path = public as
$$ update public.d2p_trips set team_reviewed_at = now() where id = trip $$;

-- ---------------------------------------------------------------------------
-- 8. Steps 9 and 10: pickup day and completion
-- ---------------------------------------------------------------------------
create or replace function public.d2p_trip_day(trip uuid, action text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); t public.d2p_trips; other uuid; who_name text; today date; mine_scored boolean;
begin
  select * into t from public.d2p_trips x where x.id = trip and x.status in ('confirmed', 'completed') and (x.requester = me or x.companion = me) for update;
  if t.id is null then raise exception 'D2P: Trip not found.'; end if;
  other := case when t.requester = me then t.companion else t.requester end;
  who_name := public.d2p_short_name((public.d2p_profile(me)).display_name);
  today := public.d2p_airport_today(t.airport);

  if action = 'sos' then
    -- never refused for someone on the trip, and never held back as a repeat
    if not public.d2p_blocked(me, other) then perform public.d2p_notify(other, who_name || ' pressed SOS. Call them now.', '/dashboard/landra'); end if;
  elsif public.d2p_blocked(me, other) then raise exception 'D2P: Trip not found.';
  elsif action = 'thanks' then perform public.d2p_notify(other, who_name || ' says thanks', '/dashboard/landra');
  elsif t.status <> 'confirmed' then raise exception 'D2P: This trip is complete.';
  elsif action in ('met', 'complete') and today < t.arrival_date - (case when action = 'met' then 1 else 0 end) then
    raise exception 'D2P: You can mark this on the arrival day.';
  elsif action = 'met' then
    update public.d2p_trips set met_at = coalesce(met_at, now()) where id = t.id;
    if t.met_at is null then perform public.d2p_notify(other, who_name || ' marked: they met', '/dashboard/landra'); end if;
  elsif action = 'late' then perform public.d2p_notify(other, who_name || ' is running late', '/dashboard/landra');
  elsif action in ('flight_on_time', 'flight_delayed', 'flight_landed') then
    -- reported by the two people; a live flight feed can write the same columns later
    if t.flight_status is distinct from substr(action, 8) then
      update public.d2p_trips set flight_status = substr(action, 8), flight_status_at = now(), flight_status_by = me where id = t.id;
      perform public.d2p_notify(other, who_name || ' updated the flight status', '/dashboard/landra');
    end if;
  elsif action = 'switch' then
    if t.switch_requested_by is not null and t.switch_requested_by <> me then
      update public.d2p_trips set main_point = case main_point when 'airport' then 'city' else 'airport' end, switch_requested_by = null where id = t.id;
      perform public.d2p_notify(other, 'Both confirmed: the meeting point has switched', '/dashboard/landra');
    elsif t.switch_requested_by is null then
      update public.d2p_trips set switch_requested_by = me where id = t.id;
      perform public.d2p_notify(other, who_name || ' asks to switch the meeting point. Confirm to switch.', '/dashboard/landra');
    end if;
  elsif action = 'keep' then
    if t.switch_requested_by is not null then update public.d2p_trips set switch_requested_by = null where id = t.id; end if;
  elsif action = 'complete' then
    update public.d2p_trips set requester_done = requester_done or requester = me, companion_done = companion_done or companion = me where id = t.id;
    update public.d2p_trips set status = 'completed', step = 10, closed_at = now() where id = t.id and requester_done and companion_done;
    if found then
      -- "Only one completed trip ever counts toward the 100 points."
      mine_scored := not exists (select 1 from public.d2p_points x where x.member_id = t.requester and x.kind = 'trip');
      perform public.d2p_award(t.requester, 'trip', 'once', 20);
      update public.d2p_trips set requester_scored = mine_scored where id = t.id;
      mine_scored := not exists (select 1 from public.d2p_points x where x.member_id = t.companion and x.kind = 'trip');
      perform public.d2p_award(t.companion, 'trip', 'once', 20);
      update public.d2p_trips set companion_scored = mine_scored where id = t.id;
    end if;
    perform public.d2p_notify(other, who_name || ' confirmed the trip is complete', '/dashboard/landra');
  else raise exception 'D2P: That action is not available.';
  end if;
  insert into public.d2p_trip_events (trip_id, member_id, kind) values (t.id, me, action);
end $$;

-- "Pickup checklist: count bags, cart, meeting door." Each person ticks their own.
create or replace function public.d2p_trip_bags_tick(trip uuid, item text, done boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if item not in ('count_bags', 'cart', 'meeting_door') then raise exception 'D2P: That item is not on the list.'; end if;
  update public.d2p_trip_checks c set bag_checklist = jsonb_set(c.bag_checklist, array[item], to_jsonb(coalesce(done, false)))
    from public.d2p_trips t where t.id = c.trip_id and c.trip_id = trip and c.member_id = me
      and t.status = 'confirmed' and (t.requester = me or t.companion = me);
  if not found then raise exception 'D2P: Trip not found.'; end if;
end $$;

-- For the server's SOS text message only. Returns the caller's own trip-share contact.
create or replace function public.d2p_trip_sos_contact(trip uuid, member uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('phone', c.share_phone, 'name', c.share_name,
      'member', public.d2p_short_name((public.d2p_profile(member)).display_name), 'airport', a.short_name,
      'point', case t.main_point when 'airport' then t.meet_airport else t.meet_city end)
  from public.d2p_trips t join public.d2p_trip_checks c on c.trip_id = t.id and c.member_id = member
    join public.d2p_airports a on a.code = t.airport
  where t.id = trip and t.status in ('confirmed', 'completed') and (t.requester = member or t.companion = member) and c.share_phone <> ''
$$;

-- ---------------------------------------------------------------------------
-- 9. What each person sees
-- ---------------------------------------------------------------------------
create or replace function public.d2p_trip_view(t public.d2p_trips, me uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare other uuid := case when t.requester = me then t.companion else t.requester end; open_contact boolean; mine public.d2p_trip_checks;
begin
  -- contacts: after both finish, until 30 days after the trip, never across a block
  open_contact := other is not null and not public.d2p_blocked(me, other)
    and (t.status = 'confirmed' or (t.status = 'completed' and t.closed_at > now() - interval '30 days'));
  select * into mine from public.d2p_trip_checks c where c.trip_id = t.id and c.member_id = me;
  return (to_jsonb(t) - array['needs_reminded_at', 'needs_team_review', 'team_reviewed_at', 'flight_status_by', 'requester_scored', 'companion_scored', 'insurance_requested_at']) || jsonb_build_object(
    'isRequester', t.requester = me,
    'partner', case when other is not null then public.d2p_card(other, me) end,
    'myChecks', case when t.companion is not null then public.d2p_trip_checklist(t, me) end,
    'theirChecks', case when t.companion is not null then public.d2p_trip_checklist(t, other) end,
    'agreement', (select to_jsonb(c) - array['trip_id', 'member_id', 'bag_checklist']
      || jsonb_build_object('videoCurrent', c.video and c.video_version = public.d2p_video_version(),
        'responsibilityCurrent', c.responsibility and c.responsibility_version = public.d2p_responsibility_version())
      from public.d2p_trip_checks c where c.trip_id = t.id and c.member_id = me),
    'bagChecklist', coalesce(mine.bag_checklist, '{}'::jsonb),
    'contact', case when open_contact then public.d2p_contact(other) end,
    -- the family also gets the companion's trip-share contact, at the same moment
    'partnerShare', case when open_contact and t.requester = me then
      (select jsonb_build_object('name', c.share_name, 'phone', c.share_phone) from public.d2p_trip_checks c where c.trip_id = t.id and c.member_id = other) end,
    'terminal', coalesce((select p.terminal from public.d2p_meeting_points p where p.airport = t.airport and p.kind = 'airport' and p.label = t.meet_airport), ''),
    'flightReportedBy', case when t.flight_status_by is not null then public.d2p_short_name((public.d2p_profile(t.flight_status_by)).display_name) end,
    'insured', exists (select 1 from public.d2p_insurance i where i.member_id = t.requester and i.expires_on >= coalesce(t.arrival_date_end, t.arrival_date, current_date)),
    'insuranceRequested', t.requester = me and t.insurance_requested_at is not null,
    'scored', case when t.requester = me then t.requester_scored else t.companion_scored end,
    'today', public.d2p_airport_today(t.airport),
    -- No trip-share name or phone here: nothing is shared until both finish the safety check.
    'offers', case when t.requester = me and t.status in ('open', 'paused') then
      (select coalesce(jsonb_agg(jsonb_build_object('member', public.d2p_card(o.helper, me), 'luggage', o.luggage,
          'fits', o.luggage <> 'no' and exists (select 1 from public.d2p_trip_needs n where n.trip_id = t.id
            and o.bag_capacity >= n.checked_bags + n.carry_on and (o.luggage = 'yes' or n.checked_bags = 0)),
          'bags', coalesce((select n.checked_bags + n.carry_on from public.d2p_trip_needs n where n.trip_id = t.id), 0)) order by o.created_at), '[]')
       from public.d2p_trip_offers o where o.trip_id = t.id and not public.d2p_blocked(me, o.helper) and public.d2p_can_help(o.helper)) end);
end $$;

create or replace function public.d2p_landra_state() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); m record; c public.d2p_landra_content;
begin
  perform public.d2p_housekeeping(me);
  -- something checked outside this screen (ORCID, insurance) may have completed a safety check
  for m in select x.id from public.d2p_trips x where x.status = 'matched' and (x.requester = me or x.companion = me) loop
    perform public.d2p_trip_evaluate(m.id);
  end loop;
  select * into c from public.d2p_landra_content;
  return jsonb_build_object(
    'teamOn', public.d2p_team_on(),
    'canHelp', public.d2p_can_help(me),
    'airports', (select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'shortName', a.short_name, 'arrival', a.arrival,
        'transit', a.transit, 'departure', a.departure, 'emergency', a.emergency_number) order by a.position)
      from public.d2p_airports a where a.active),
    'points', (select coalesce(jsonb_agg(jsonb_build_object('airport', p.airport, 'kind', p.kind, 'label', p.label, 'placeholder', p.is_placeholder)
        order by p.position, p.label), '[]') from public.d2p_meeting_points p where p.approved),
    'walkthroughs', (select coalesce(jsonb_agg(jsonb_build_object('airport', w.airport, 'stage', w.stage, 'steps', w.steps, 'map', w.map_image_url,
        'lastChecked', w.last_checked, 'placeholder', w.is_placeholder,
        'stale', w.last_checked is not null and w.last_checked <= current_date - interval '6 months')), '[]') from public.d2p_walkthroughs w),
    'content', jsonb_build_object(
      'video', case when public.d2p_video_version() <> 'placeholder' then c.video_url end,
      'captionsEn', c.captions_en_url, 'captionsHi', c.captions_hi_url,
      'responsibility', c.responsibility_text, 'responsibilityApproved', public.d2p_responsibility_version() <> 'placeholder',
      'strongAirportMain', c.strong_airport_main, 'helpLinesVerifiedOn', c.help_lines_verified_on),
    -- own trip: the active one, or one finished in the last 30 days
    'trip', (select public.d2p_trip_view(t, me) from public.d2p_trips t where t.requester = me
      and (t.status not in ('completed', 'cancelled') or (t.status = 'completed' and t.closed_at > now() - interval '30 days'))
      order by (t.status not in ('completed', 'cancelled')) desc, t.created_at desc limit 1),
    'helping', (select coalesce(jsonb_agg(public.d2p_trip_view(t, me) order by t.created_at desc), '[]') from public.d2p_trips t
      where t.companion = me and (t.status in ('matched', 'confirmed') or (t.status = 'completed' and t.closed_at > now() - interval '30 days'))
        and not public.d2p_blocked(me, t.requester)),
    -- the board shows the trip summary only: no needs, bags, child counts or contacts
    'board', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'airport', t.airport, 'who', t.who, 'arrival', t.arrival_date,
        'arrivalEnd', t.arrival_date_end, 'whenKind', t.when_kind, 'window', t.meeting_window, 'help', t.help_kind, 'care', t.care_level,
        'member', public.d2p_card(t.requester, me),
        'offered', exists (select 1 from public.d2p_trip_offers o where o.trip_id = t.id and o.helper = me)) order by t.sent_at), '[]')
      from public.d2p_trips t where public.d2p_trip_visible(t, me)),
    -- offers still waiting, so they can be taken back
    'myOffers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'airport', t.airport, 'arrival', t.arrival_date) order by o.created_at desc), '[]')
      from public.d2p_trip_offers o join public.d2p_trips t on t.id = o.trip_id
      where o.helper = me and o.status = 'offered' and t.status in ('open', 'paused') and not public.d2p_blocked(me, t.requester)),
    -- "Either side can still report a problem after the trip."
    'past', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'airport', t.airport, 'arrival', t.arrival_date, 'status', t.status,
        'member', public.d2p_card(case when t.requester = me then t.companion else t.requester end, me)) order by t.closed_at desc), '[]')
      from public.d2p_trips t where t.companion is not null and (t.requester = me or t.companion = me)
        and (t.status = 'cancelled' or (t.status = 'completed' and t.closed_at <= now() - interval '30 days'))
        and not public.d2p_blocked(t.requester, t.companion)));
end $$;

-- ---------------------------------------------------------------------------
-- 10. Deletion and the reminder
-- ---------------------------------------------------------------------------
-- "Needs, bag and child counts deleted 30 days after the trip." Also closes trips whose date has long passed, so
-- nothing waits forever.
create or replace function public.d2p_landra_retention() returns integer language plpgsql security definer set search_path = public as $$
declare removed integer;
begin
  update public.d2p_trips t set status = 'cancelled', closed_at = (coalesce(t.arrival_date_end, t.arrival_date) + 1)::timestamptz
    where t.status in ('draft', 'open', 'paused') and coalesce(t.arrival_date_end, t.arrival_date) < public.d2p_airport_today(t.airport) - 1;
  update public.d2p_trips t set status = 'cancelled', closed_at = (coalesce(t.arrival_date_end, t.arrival_date) + 1)::timestamptz
    where t.status in ('matched', 'confirmed') and coalesce(t.arrival_date_end, t.arrival_date) < public.d2p_airport_today(t.airport) - 7;
  with gone as (
    delete from public.d2p_trip_needs n using public.d2p_trips t where t.id = n.trip_id and t.closed_at < now() - interval '30 days'
    returning n.trip_id)
  update public.d2p_trips x set needs_deleted_at = now() from gone where x.id = gone.trip_id;
  get diagnostics removed = row_count;
  -- Trip-share contacts are other people's names and numbers: they go at the same time.
  delete from public.d2p_trip_offers o using public.d2p_trips t where t.id = o.trip_id and t.closed_at < now() - interval '30 days';
  update public.d2p_trip_checks c set share_name = '', share_phone = '' from public.d2p_trips t
    where t.id = c.trip_id and t.closed_at < now() - interval '30 days' and (c.share_name <> '' or c.share_phone <> '');
  update public.d2p_trip_checks c set bag_checklist = '{}'::jsonb from public.d2p_trips t
    where t.id = c.trip_id and t.closed_at < now() - interval '30 days' and c.bag_checklist <> '{}'::jsonb;
  return removed;
end $$;

-- One reminder email, three days before the deletion. The server claims it first, so it can never go twice.
create or replace function public.d2p_claim_landra_reminders(days_before integer) returns jsonb language sql security definer set search_path = public as $$
  with claimed as (
    update public.d2p_trips t set needs_reminded_at = now()
    where t.id in (select x.id from public.d2p_trips x where x.needs_reminded_at is null and x.closed_at is not null
        and x.closed_at <= now() - make_interval(days => 30 - least(greatest(days_before, 1), 29)) and x.closed_at > now() - interval '30 days'
        and exists (select 1 from public.d2p_trip_needs n where n.trip_id = x.id) order by x.closed_at limit 100)
    returning t.id, t.requester, t.closed_at)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', u.email, 'deleteOn', (c.closed_at + interval '30 days')::date)), '[]'::jsonb)
  from claimed c join auth.users u on u.id = c.requester
$$;

create or replace function public.d2p_release_landra_reminder(trip uuid) returns void language sql security definer set search_path = public as
$$ update public.d2p_trips set needs_reminded_at = null where id = trip $$;

create or replace function public.d2p_housekeeping(me uuid) returns void language plpgsql security definer set search_path = public as $$
declare h record;
begin
  update public.d2p_hellos set status = 'expired' where status = 'open' and expires_at <= now();
  perform public.d2p_landra_retention();
  for h in select * from public.d2p_hellos where requester = me and notify_when_free and status = 'expired' loop
    if (select count(*) from public.d2p_wider_pool(me, h.field, h.reach)) >= 3 then
      update public.d2p_hellos set notify_when_free = false where id = h.id;
      perform public.d2p_notify(me, 'People in your field are free now', '/dashboard/peerhello');
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 11. Execution rights: nothing by default, then only the entry points
-- ---------------------------------------------------------------------------
revoke all on function public.d2p_airport_today(text), public.d2p_video_version(), public.d2p_responsibility_version(), public.d2p_landra_blockers(),
  public.d2p_guard_landra_flag(), public.d2p_has_contact(text), public.d2p_trip_strong(uuid), public.d2p_point_ok(text, text, text),
  public.d2p_check_last_minute(text, date, time), public.d2p_trip_save(integer, jsonb), public.d2p_tell_offerers(uuid, text),
  public.d2p_trip_request(uuid, text), public.d2p_trip_visible(public.d2p_trips, uuid), public.d2p_trip_offer(uuid, text, integer, text, text),
  public.d2p_trip_choose(uuid, uuid), public.d2p_trip_withdraw(uuid), public.d2p_trip_checklist(public.d2p_trips, uuid), public.d2p_trip_evaluate(uuid),
  public.d2p_trip_check(uuid, jsonb), public.d2p_trip_insurance_request(uuid), public.d2p_team_verify_insurance(text, date),
  public.d2p_team_review_trip(uuid), public.d2p_trip_day(uuid, text), public.d2p_trip_bags_tick(uuid, text, boolean),
  public.d2p_trip_sos_contact(uuid, uuid), public.d2p_trip_view(public.d2p_trips, uuid), public.d2p_landra_state(), public.d2p_landra_retention(),
  public.d2p_claim_landra_reminders(integer), public.d2p_release_landra_reminder(uuid), public.d2p_housekeeping(uuid),
  public.d2p_trip_needs_view(uuid)
  from public, anon, authenticated;
grant execute on function public.d2p_trip_save(integer, jsonb), public.d2p_trip_request(uuid, text),
  public.d2p_trip_offer(uuid, text, integer, text, text), public.d2p_trip_choose(uuid, uuid), public.d2p_trip_withdraw(uuid),
  public.d2p_trip_check(uuid, jsonb), public.d2p_trip_insurance_request(uuid), public.d2p_trip_day(uuid, text),
  public.d2p_trip_bags_tick(uuid, text, boolean), public.d2p_landra_state(), public.d2p_trip_needs_view(uuid) to authenticated;
grant execute on function public.d2p_trip_sos_contact(uuid, uuid), public.d2p_landra_retention(),
  public.d2p_claim_landra_reminders(integer), public.d2p_release_landra_reminder(uuid) to service_role;
