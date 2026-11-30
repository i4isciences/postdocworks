-- What passes between Doc2Postdoc and eyewee, exactly:
--   to eyewee: name, role, career stage, research field, research keywords and the papers on the profile;
--   from eyewee: only that the member used it on a given day.
-- Apply after 202611300011_legal_effective_dates.sql. Safe to run again.

-- The fields changed, so an earlier "Connect" no longer counts: the member is asked again.
create or replace function public.d2p_eyewee_fields_version() returns text language sql immutable as $$ select '2026-11-30' $$;

-- "The papers on your profile": the PubMed ID, and only once the member's name was found among its authors.
create or replace function public.d2p_eyewee_export_fields(member uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'displayName', display_name,
    'role', case role::text when 'phd_student' then 'PhD student' when 'postdoc' then 'Postdoc' when 'faculty' then 'Faculty' else '' end,
    'stage', case stage_code when 'doc1' then 'Doc 1' when 'doc2' then 'Doc 2' when 'postdoc' then 'Postdoc' when 'faculty' then 'Faculty' else '' end,
    'field', pillar,
    'focusKeywords', to_jsonb(focus_keywords),
    'papers', case when pubmed_verified_at is not null and pubmed_id <> '' then jsonb_build_array(pubmed_id) else '[]'::jsonb end)
  from public.doc2postdoc_profiles where id = member
$$;

-- Used on a day: one row for each member and day, with no tool name and no time of day.
-- Nothing is recorded unless the member's latest choice is still Connect.
create or replace function public.d2p_eyewee_record(member uuid, tool text default '') returns void
language plpgsql security definer set search_path = public as $$
declare n integer; today timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  if not public.d2p_eyewee_agreed(member) then return; end if;
  perform 1 from public.doc2postdoc_profiles where id = member for update;
  if not found then return; end if;
  if exists (select 1 from public.d2p_eyewee_uses u where u.member_id = member and u.used_at = today) then return; end if;
  insert into public.d2p_eyewee_uses (member_id, tool, used_at) values (member, '', today);
  select count(*) into n from public.d2p_points where member_id = member and kind = 'eyewee';
  -- 5 points for a day of use, up to 10 in total.
  if n < 2 then perform public.d2p_award(member, 'eyewee', (n + 1)::text, 5); end if;
end $$;

-- A safety copy of the rows about to be changed, so a rollback can put them back. Server-only.
create table if not exists public.d2p_eyewee_uses_before_20261130 as table public.d2p_eyewee_uses;
alter table public.d2p_eyewee_uses_before_20261130 enable row level security;
revoke all on public.d2p_eyewee_uses_before_20261130 from anon, authenticated;

-- Remove the tool names and times already stored, then keep one row for each member and day.
update public.d2p_eyewee_uses set tool = '', used_at = date_trunc('day', used_at at time zone 'utc') at time zone 'utc'
  where tool <> '' or used_at <> date_trunc('day', used_at at time zone 'utc') at time zone 'utc';
delete from public.d2p_eyewee_uses a using public.d2p_eyewee_uses b
  where a.member_id = b.member_id and a.used_at = b.used_at and a.ctid > b.ctid;

revoke all on function public.d2p_eyewee_fields_version(), public.d2p_eyewee_export_fields(uuid), public.d2p_eyewee_record(uuid, text)
  from public, anon, authenticated;
grant execute on function public.d2p_eyewee_record(uuid, text) to service_role;
