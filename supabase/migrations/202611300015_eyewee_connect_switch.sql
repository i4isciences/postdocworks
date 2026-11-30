-- Ranjit, November 30, 2026: "Connect stays OFF until I have seen both and written go."
-- Apply after 202611300014_faculty_off_and_connect_dates.sql. Safe to run again (it never changes the switch).
--
-- The switch is in the database, which both apps share, so no browser or app setting can get round it. While it
-- is off nobody can choose Connect, nothing is sent to eyewee and no use is recorded, including for anyone who
-- chose Connect earlier. "Not now" and disconnecting still work.
--
-- After "go", and only then, run:
--   update public.d2p_flags set enabled = true where name = 'eyewee_connect';

insert into public.d2p_flags (name) values ('eyewee_connect') on conflict (name) do nothing;

-- the Connect screen and the dashboard ask this
create or replace function public.d2p_eyewee_connect_open() returns boolean language sql stable security definer set search_path = public as
$$ select public.d2p_open('eyewee_connect') $$;

create or replace function public.d2p_eyewee_choose(choice text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if choice not in ('connect', 'not_now') then raise exception 'D2P: That choice is not available.'; end if;
  if choice = 'connect' and not public.d2p_open('eyewee_connect') then raise exception 'D2P: Connecting to eyewee is not on yet.'; end if;
  insert into public.d2p_eyewee_choices (member_id, fields_version, choice, chosen_at)
  values (me, public.d2p_eyewee_fields_version(), choice, clock_timestamp());
end $$;

create or replace function public.d2p_eyewee_export(member uuid) returns jsonb language sql stable security definer set search_path = public as
$$ select case when public.d2p_open('eyewee_connect') and public.d2p_eyewee_agreed(member) then public.d2p_eyewee_export_fields(member) end $$;

create or replace function public.d2p_eyewee_record(member uuid, tool text default '') returns void
language plpgsql security definer set search_path = public as $$
declare n integer; today timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  if not public.d2p_open('eyewee_connect') or not public.d2p_eyewee_agreed(member) then return; end if;
  perform 1 from public.doc2postdoc_profiles where id = member for update;
  if not found then return; end if;
  if exists (select 1 from public.d2p_eyewee_uses u where u.member_id = member and u.used_at = today) then return; end if;
  insert into public.d2p_eyewee_uses (member_id, tool, used_at) values (member, '', today);
  select count(*) into n from public.d2p_points where member_id = member and kind = 'eyewee';
  -- 5 points for a day of use, up to 10 in total.
  if n < 2 then perform public.d2p_award(member, 'eyewee', (n + 1)::text, 5); end if;
end $$;

revoke all on function public.d2p_eyewee_connect_open(), public.d2p_eyewee_choose(text), public.d2p_eyewee_export(uuid),
  public.d2p_eyewee_record(uuid, text) from public, anon, authenticated;
grant execute on function public.d2p_eyewee_connect_open(), public.d2p_eyewee_choose(text) to authenticated;
grant execute on function public.d2p_eyewee_connect_open() to service_role;
grant execute on function public.d2p_eyewee_export(uuid), public.d2p_eyewee_record(uuid, text) to service_role;
