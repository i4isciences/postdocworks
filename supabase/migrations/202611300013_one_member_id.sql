-- One eyewee member ID for each person (eyewee Privacy Policy 2.17 and Terms 3.7; Doc2Postdoc Privacy Policy 4A.3).
-- Apply after 202611300012_eyewee_share_agreed_only.sql. Safe to run again.
--
-- The two apps have separate sign-ins. A person is matched by the email address they proved they control in each,
-- so the ID is the same wherever it is first made. This registry is the only source of truth for the ID and for the
-- public page switch. The two columns on doc2postdoc_profiles are a copy that the dashboard reads.
-- eyewee gets nothing from a Doc2Postdoc profile through this: only the ID and the switch.
--
-- Replacing an ID is not built: it waits for the hard launch (fix list, item 21).

create table if not exists public.eyewee_member_ids (
  email text primary key check (email = lower(btrim(email)) and email <> ''),
  member_id text not null unique,
  is_public boolean not null default false,
  d2p_user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists eyewee_member_ids_d2p_idx on public.eyewee_member_ids (d2p_user_id);

-- "Retired IDs are kept only in a form that prevents their reuse": a hash, with nothing about whose it was.
create table if not exists public.eyewee_retired_ids (id_hash text primary key);

alter table public.eyewee_member_ids enable row level security;
alter table public.eyewee_retired_ids enable row level security;
revoke all on public.eyewee_member_ids, public.eyewee_retired_ids from anon, authenticated;

create or replace function public.eyewee_id_hash(code text) returns text language sql immutable as
$$ select encode(sha256(convert_to(code, 'UTF8')), 'hex') $$;

create or replace function public.eyewee_retire_id() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or new.member_id is distinct from old.member_id then
    insert into public.eyewee_retired_ids (id_hash) values (public.eyewee_id_hash(old.member_id)) on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists eyewee_member_ids_retire on public.eyewee_member_ids;
create trigger eyewee_member_ids_retire after update or delete on public.eyewee_member_ids
  for each row execute function public.eyewee_retire_id();

-- random() can be predicted; sha256 over a version-4 UUID cannot. 32 symbols, so one byte maps evenly.
create or replace function public.eyewee_new_member_id() returns text language plpgsql volatile security definer set search_path = public as $$
declare bytes bytea; candidate text;
begin
  loop
    bytes := sha256(uuid_send(gen_random_uuid()));
    select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + get_byte(bytes, i) % 32, 1), '' order by i)
      into candidate from generate_series(0, 8) i;
    candidate := substr(candidate, 1, 4) || '-' || substr(candidate, 5, 4) || '-' || substr(candidate, 9, 1);
    exit when not exists (select 1 from public.eyewee_member_ids where member_id = candidate)
      and not exists (select 1 from public.eyewee_retired_ids where id_hash = public.eyewee_id_hash(candidate));
  end loop;
  return candidate;
end $$;

-- This person's row, made at their first sign-in. The public page starts off.
create or replace function public.eyewee_member_row(p_email text) returns public.eyewee_member_ids
language plpgsql security definer set search_path = public as $$
declare address text := lower(btrim(coalesce(p_email, ''))); found_row public.eyewee_member_ids;
begin
  if address = '' then raise exception 'An email address is required.'; end if;
  select * into found_row from public.eyewee_member_ids where email = address;
  if not found then
    insert into public.eyewee_member_ids (email, member_id) values (address, public.eyewee_new_member_id())
      on conflict (email) do nothing;
    select * into found_row from public.eyewee_member_ids where email = address;
  end if;
  return found_row;
end $$;

-- Members who already have an ID keep it, and keep their switch.
insert into public.eyewee_member_ids (email, member_id, is_public, d2p_user_id)
select distinct on (lower(btrim(u.email))) lower(btrim(u.email)), p.eyewee_id, p.eyewee_public, p.id
from public.doc2postdoc_profiles p join auth.users u on u.id = p.id
where p.eyewee_id is not null and u.email_confirmed_at is not null and btrim(coalesce(u.email, '')) <> ''
  and not exists (select 1 from public.eyewee_member_ids r where r.member_id = p.eyewee_id)
order by lower(btrim(u.email)), p.eyewee_id
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- eyewee's server (service key only). The email is the one eyewee's own sign-in proved.
-- ---------------------------------------------------------------------------
create or replace function public.eyewee_member_id_get(p_email text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.eyewee_member_ids := public.eyewee_member_row(p_email);
begin
  return jsonb_build_object('memberId', r.member_id, 'isPublic', r.is_public);
end $$;

create or replace function public.eyewee_member_id_set_public(p_email text, p_public boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.eyewee_member_ids := public.eyewee_member_row(p_email);
begin
  update public.eyewee_member_ids set is_public = coalesce(p_public, false) where email = r.email returning * into r;
  return jsonb_build_object('memberId', r.member_id, 'isPublic', r.is_public);
end $$;

-- ---------------------------------------------------------------------------
-- Doc2Postdoc: the dashboard uses the same ID and the same switch.
-- ---------------------------------------------------------------------------
-- Copies the registry onto the profile. It never copies the other way, so a profile cannot choose its own ID.
create or replace function public.d2p_sync_member_id(member uuid) returns void language plpgsql security definer set search_path = public as $$
declare address text; r public.eyewee_member_ids;
begin
  select email into address from auth.users where id = member and email_confirmed_at is not null;
  if btrim(coalesce(address, '')) = '' then return; end if;
  r := public.eyewee_member_row(address);
  update public.eyewee_member_ids set d2p_user_id = member where email = r.email and d2p_user_id is distinct from member;
  update public.doc2postdoc_profiles set eyewee_id = r.member_id, eyewee_public = r.is_public
    where id = member and (eyewee_id is distinct from r.member_id or eyewee_public is distinct from r.is_public);
end $$;

-- the dashboard's old generator now draws from the registry's, so a retired ID cannot come back
create or replace function public.d2p_new_eyewee_id() returns text language sql volatile security definer set search_path = public as
$$ select public.eyewee_new_member_id() $$;

create or replace function public.d2p_me() returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); result jsonb;
begin
  perform public.d2p_sync_member_id(me);
  result := public.d2p_me_base();
  return result || jsonb_build_object('status', public.d2p_member_status(me),
    'usage', (select count(*) from public.d2p_eyewee_uses u where u.member_id = me and u.used_at > now() - interval '24 hours'));
end $$;

-- the on/off switch only; it starts off and nothing else ever turns it on
create or replace function public.d2p_eyewee_settings(make_public boolean, regenerate boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid(); address text;
begin
  if regenerate then raise exception 'D2P: Replacing your member ID is not available yet.'; end if;
  if make_public is null then return; end if;
  select email into address from auth.users where id = me and email_confirmed_at is not null;
  if btrim(coalesce(address, '')) = '' then raise exception 'D2P: Confirm your email address first.'; end if;
  perform public.d2p_sync_member_id(me);
  perform public.eyewee_member_id_set_public(address, make_public);
  perform public.d2p_sync_member_id(me);
end $$;

-- One lookup for both apps' public pages. Only the status and the badges the member chose leave it:
-- no name, email, research field or institution. A person with no Doc2Postdoc profile shows as "Member".
create or replace function public.eyewee_public_page(code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'verified', coalesce(public.d2p_member_status(p.id) = 'verified', false),
    'badges', to_jsonb(array(select b from unnest(public.d2p_badges(p.id)) b where b = any (p.eyewee_public_badges))))
  from public.eyewee_member_ids r
  left join auth.users u on lower(btrim(u.email)) = r.email and u.email_confirmed_at is not null
  left join public.doc2postdoc_profiles p on p.id = u.id
  where r.member_id = upper(code) and r.is_public
  order by p.id nulls last
  limit 1
$$;

create or replace function public.d2p_public_page(code text) returns jsonb language sql stable security definer set search_path = public as
$$ select public.eyewee_public_page(code) $$;

-- A deleted Doc2Postdoc account must not leave a public page switched on. The ID itself stays while the person
-- still uses eyewee; deleting their eyewee_member_ids row retires it for good.
create or replace function public.d2p_close_member_page() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.eyewee_member_ids set is_public = false, d2p_user_id = null where d2p_user_id = old.id;
  return old;
end $$;
drop trigger if exists d2p_close_member_page on public.doc2postdoc_profiles;
create trigger d2p_close_member_page after delete on public.doc2postdoc_profiles
  for each row execute function public.d2p_close_member_page();

revoke all on function public.eyewee_id_hash(text), public.eyewee_retire_id(), public.eyewee_new_member_id(),
  public.eyewee_member_row(text), public.eyewee_member_id_get(text), public.eyewee_member_id_set_public(text, boolean),
  public.eyewee_public_page(text), public.d2p_sync_member_id(uuid), public.d2p_new_eyewee_id(), public.d2p_me(),
  public.d2p_eyewee_settings(boolean, boolean), public.d2p_public_page(text), public.d2p_close_member_page()
  from public, anon, authenticated;
grant execute on function public.eyewee_member_id_get(text), public.eyewee_member_id_set_public(text, boolean),
  public.eyewee_public_page(text) to service_role;
grant execute on function public.d2p_me(), public.d2p_eyewee_settings(boolean, boolean) to authenticated;
grant execute on function public.d2p_public_page(text) to anon, authenticated;
