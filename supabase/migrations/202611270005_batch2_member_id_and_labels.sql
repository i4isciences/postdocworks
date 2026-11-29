-- Ran's fix list, BATCH 2 (member ID, public page, labels), and items 10 and 19 of the Consent and Notice Wording.
-- Apply after 202611270004_batch1_signup_and_verified.sql. Safe to run again.
--
--   8. The public page shows only "Verified member" or "Member", plus the badges the member chose.
--  10. Other members see "Verified member" (publication record + professional profile) or "Member".
--  13. The member ID is made at first sign-in from a secure random source; the public page starts off.
--  19. The member's choice about connecting to eyewee is stored with a date.
--  21. Replacing the ID waits for the hard launch.

alter table public.doc2postdoc_profiles add column if not exists eyewee_public_badges text[] not null default '{}';

-- 13. random() can be predicted; sha256 over a version-4 UUID cannot. 32 symbols, so one byte maps evenly.
create or replace function public.d2p_new_eyewee_id() returns text language plpgsql volatile security definer set search_path = public as $$
declare bytes bytea; candidate text;
begin
  loop
    bytes := sha256(uuid_send(gen_random_uuid()));
    select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + get_byte(bytes, i) % 32, 1), '' order by i)
      into candidate from generate_series(0, 8) i;
    candidate := substr(candidate, 1, 4) || '-' || substr(candidate, 5, 4) || '-' || substr(candidate, 9, 1);
    exit when not exists (select 1 from public.doc2postdoc_profiles where eyewee_id = candidate);
  end loop;
  return candidate;
end $$;

-- the on/off switch only; it starts off and nothing else ever turns it on
create or replace function public.d2p_eyewee_settings(make_public boolean, regenerate boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if regenerate then raise exception 'D2P: Replacing your member ID is not available yet.'; end if;
  update public.doc2postdoc_profiles set eyewee_public = coalesce(make_public, eyewee_public) where id = me;
end $$;

create or replace function public.d2p_eyewee_public_badges(chosen text[]) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  update public.doc2postdoc_profiles
    set eyewee_public_badges = array(select b from unnest(public.d2p_badges(me)) b where b = any (coalesce(chosen, '{}')))
    where id = me;
end $$;

-- 8. Nothing else leaves: no name, field or institution.
create or replace function public.d2p_public_page(code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'verified', public.d2p_member_status(p.id) = 'verified',
    'badges', to_jsonb(array(select b from unnest(public.d2p_badges(p.id)) b where b = any (p.eyewee_public_badges))))
  from public.doc2postdoc_profiles p where p.eyewee_id = upper(code) and p.eyewee_public
$$;

-- 10. The card other members see: "verified" now means the Verified member rule.
-- (Say hello and Landra still require ORCID sign-in; their rules are in Batch 4.)
create or replace function public.d2p_card(p uuid, viewer uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'name', public.d2p_short_name(display_name), 'stage', stage_code, 'field', pillar,
    'institution', institution, 'languages', languages, 'verified', public.d2p_member_status(id) = 'verified',
    'badges', to_jsonb(public.d2p_badges(id)), 'shared', to_jsonb(public.d2p_shared(id, viewer)),
    'trips', (select count(*) from public.d2p_trips t where t.status = 'completed' and t.companion = p))
  from public.doc2postdoc_profiles where id = p
$$;

-- ---------------------------------------------------------------------------
-- 19. Connecting to eyewee
-- ---------------------------------------------------------------------------
-- Raise this when the fields sent to eyewee change: the notice is then shown again, and nothing is sent until
-- the member chooses Connect again. Keep in step with lib/d2p/legal.ts.
create or replace function public.d2p_eyewee_fields_version() returns text language sql immutable as $$ select '2026-11-26' $$;

create table if not exists public.d2p_eyewee_choices (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.doc2postdoc_profiles(id) on delete cascade,
  fields_version text not null,
  choice text not null check (choice in ('connect', 'not_now')),
  chosen_at timestamptz not null default now()
);
create index if not exists d2p_eyewee_choices_member_idx on public.d2p_eyewee_choices (member_id, chosen_at desc);
alter table public.d2p_eyewee_choices enable row level security;
revoke all on public.d2p_eyewee_choices from anon, authenticated;

create or replace function public.d2p_eyewee_choose(choice text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if choice not in ('connect', 'not_now') then raise exception 'D2P: That choice is not available.'; end if;
  insert into public.d2p_eyewee_choices (member_id, fields_version, choice, chosen_at)
  values (me, public.d2p_eyewee_fields_version(), choice, clock_timestamp());
end $$;

create or replace function public.d2p_eyewee_agreed(member uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.choice = 'connect' from public.d2p_eyewee_choices c
    where c.member_id = member and c.fields_version = public.d2p_eyewee_fields_version()
    order by c.chosen_at desc limit 1), false)
$$;

-- The same fields as before (see the report to Ran about the notice wording), now only after "Connect".
do $$ begin
  if to_regprocedure('public.d2p_eyewee_export_fields(uuid)') is null then
    alter function public.d2p_eyewee_export(uuid) rename to d2p_eyewee_export_fields;
  end if;
end $$;
create or replace function public.d2p_eyewee_export(member uuid) returns jsonb language sql stable security definer set search_path = public as
$$ select case when public.d2p_eyewee_agreed(member) then public.d2p_eyewee_export_fields(member) end $$;

revoke all on function public.d2p_new_eyewee_id(), public.d2p_eyewee_settings(boolean, boolean), public.d2p_eyewee_public_badges(text[]),
  public.d2p_public_page(text), public.d2p_card(uuid, uuid), public.d2p_eyewee_fields_version(), public.d2p_eyewee_choose(text),
  public.d2p_eyewee_agreed(uuid), public.d2p_eyewee_export_fields(uuid), public.d2p_eyewee_export(uuid) from public, anon, authenticated;
grant execute on function public.d2p_eyewee_settings(boolean, boolean), public.d2p_eyewee_public_badges(text[]),
  public.d2p_eyewee_choose(text) to authenticated;
grant execute on function public.d2p_public_page(text) to anon, authenticated;
grant execute on function public.d2p_eyewee_export(uuid) to service_role;
