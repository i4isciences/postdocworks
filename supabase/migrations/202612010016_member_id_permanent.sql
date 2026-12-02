-- Ranjit, December 1, 2026: "nobody ever gets a second ID". The ID is stored once, never changes, and stays with
-- the member when their email address changes. Apply after 202611300015_eyewee_connect_switch.sql. Safe to run again.
-- It changes no existing ID and deletes no ID. Run on the live database only with a "go".
--
-- Before this file the registry found a person only by email address, so a new address meant a new ID.
--
-- Two cases are never settled automatically, because guessing could hand one person another person's ID:
--   * the new address already has an ID of its own: both are kept, the member's dashboard keeps its original ID,
--     and a person has to review it;
--   * an address that was replaced is never given a new ID, and never opens the old one.
-- Someone who uses only eyewee has no way to change their address there. For them the team runs, with the
-- service key, ONLY after Ran approves that one case, and BEFORE the new address signs in anywhere:
--   select public.eyewee_member_change_email('old@x.edu', 'new@x.edu');
-- False means nothing changed (the new address already has an ID): stop and tell Ran.
-- Every move leaves the note Ran asked for in eyewee_member_former_emails (date, ID kept, old and new address):
--   select replaced_at, member_id, email as old_email, new_email from public.eyewee_member_former_emails;
begin;

-- addresses a member has moved away from: no second ID is made for them
create table if not exists public.eyewee_member_former_emails (
  email text primary key check (email = lower(btrim(email)) and email <> ''),
  member_id text not null,
  replaced_at timestamptz not null default now()
);
alter table public.eyewee_member_former_emails add column if not exists new_email text not null default '';
create index if not exists eyewee_member_former_emails_id_idx on public.eyewee_member_former_emails (member_id);
alter table public.eyewee_member_former_emails enable row level security;
revoke all on public.eyewee_member_former_emails from anon, authenticated;

-- "Your member ID is permanent": the database refuses to change one, whoever asks.
create or replace function public.eyewee_member_id_is_permanent() returns trigger language plpgsql as $$
begin
  if new.member_id is distinct from old.member_id then raise exception 'A member ID is permanent and cannot be changed.'; end if;
  return new;
end $$;
drop trigger if exists eyewee_member_ids_permanent on public.eyewee_member_ids;
create trigger eyewee_member_ids_permanent before update on public.eyewee_member_ids
  for each row execute function public.eyewee_member_id_is_permanent();

-- This person's row, made at their first sign-in. The public page starts off.
create or replace function public.eyewee_member_row(p_email text) returns public.eyewee_member_ids
language plpgsql security definer set search_path = public as $$
declare address text := lower(btrim(coalesce(p_email, ''))); found_row public.eyewee_member_ids;
begin
  if address = '' then raise exception 'An email address is required.'; end if;
  select * into found_row from public.eyewee_member_ids where email = address;
  if not found then
    if exists (select 1 from public.eyewee_member_former_emails f where f.email = address) then
      raise exception 'This email address was replaced. Sign in with the current one.';
    end if;
    insert into public.eyewee_member_ids (email, member_id) values (address, public.eyewee_new_member_id())
      on conflict (email) do nothing;
    select * into found_row from public.eyewee_member_ids where email = address;
  end if;
  return found_row;
end $$;

-- Moves an ID to a new address. False, changing nothing, if the new address has an ID of its own or belonged to
-- another member.
create or replace function public.eyewee_move_member_email(code text, new_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare address text := lower(btrim(coalesce(new_email, ''))); old_address text;
begin
  select email into old_address from public.eyewee_member_ids where member_id = code for update;
  if old_address is null or address = '' then return false; end if;
  if old_address = address then return true; end if;
  if exists (select 1 from public.eyewee_member_ids r where r.email = address) then return false; end if;
  if exists (select 1 from public.eyewee_member_former_emails f where f.email = address and f.member_id <> code) then return false; end if;
  delete from public.eyewee_member_former_emails where email = address; -- moving back to an earlier address
  insert into public.eyewee_member_former_emails (email, member_id, new_email) values (old_address, code, address)
    on conflict (email) do update set member_id = excluded.member_id, new_email = excluded.new_email, replaced_at = now();
  update public.eyewee_member_ids set email = address where member_id = code;
  return true;
end $$;

-- for the team, for people who use only eyewee
create or replace function public.eyewee_member_change_email(old_email text, new_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare code text;
begin
  select member_id into code from public.eyewee_member_ids where email = lower(btrim(old_email));
  if code is null then return false; end if;
  return public.eyewee_move_member_email(code, new_email);
end $$;

-- deleting a member's ID (account deletion) also deletes the addresses they had before
create or replace function public.eyewee_forget_former_emails() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.eyewee_member_former_emails where member_id = old.member_id;
  return null;
end $$;
drop trigger if exists eyewee_member_ids_forget on public.eyewee_member_ids;
create trigger eyewee_member_ids_forget after delete on public.eyewee_member_ids
  for each row execute function public.eyewee_forget_former_emails();

-- Copies the registry onto the profile. A member who already has an ID keeps it, whatever their address is now.
create or replace function public.d2p_sync_member_id(member uuid) returns void language plpgsql security definer set search_path = public as $$
declare address text; r public.eyewee_member_ids;
begin
  select lower(btrim(email)) into address from auth.users where id = member and email_confirmed_at is not null;
  if coalesce(address, '') = '' then return; end if;
  select * into r from public.eyewee_member_ids where d2p_user_id = member order by created_at, member_id limit 1;
  if found then
    if r.email <> address and public.eyewee_move_member_email(r.member_id, address) then r.email := address; end if;
  else
    -- a replaced address that now belongs to a new account gets no ID until a person has looked at it
    if exists (select 1 from public.eyewee_member_former_emails f where f.email = address)
       and not exists (select 1 from public.eyewee_member_ids i where i.email = address) then return; end if;
    r := public.eyewee_member_row(address);
    update public.eyewee_member_ids set d2p_user_id = member where member_id = r.member_id;
  end if;
  update public.doc2postdoc_profiles set eyewee_id = r.member_id, eyewee_public = r.is_public
    where id = member and (eyewee_id is distinct from r.member_id or eyewee_public is distinct from r.is_public);
end $$;

-- The ID moves the moment a changed address is confirmed, not only at the next dashboard visit.
create or replace function public.d2p_email_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if lower(btrim(coalesce(new.email, ''))) is distinct from lower(btrim(coalesce(old.email, ''))) then
    begin
      -- first claim the ID of the old address, if this account never opened its dashboard
      update public.eyewee_member_ids set d2p_user_id = new.id
        where email = lower(btrim(old.email)) and d2p_user_id is null and old.email_confirmed_at is not null
          and not exists (select 1 from public.eyewee_member_ids x where x.d2p_user_id = new.id);
      perform public.d2p_sync_member_id(new.id);
    exception when others then
      raise warning 'member ID did not move with the email change: %', sqlerrm; -- never block a sign-in
    end;
  end if;
  return new;
end $$;
drop trigger if exists d2p_email_changed on auth.users;
create trigger d2p_email_changed after update of email on auth.users for each row execute function public.d2p_email_changed();

-- the public page switch acts on the member's own ID, not on whatever their address points to
create or replace function public.d2p_eyewee_settings(make_public boolean, regenerate boolean) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.d2p_uid();
begin
  if regenerate then raise exception 'D2P: Your member ID is permanent.'; end if;
  if make_public is null then return; end if;
  perform public.d2p_sync_member_id(me);
  update public.eyewee_member_ids set is_public = make_public where d2p_user_id = me;
  if not found then raise exception 'D2P: Confirm your email address first.'; end if;
  perform public.d2p_sync_member_id(me);
end $$;

-- the public page finds the Doc2Postdoc account linked to the ID first, and only then by address
create or replace function public.eyewee_public_page(code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'verified', coalesce(public.d2p_member_status(p.id) = 'verified', false),
    'badges', to_jsonb(array(select b from unnest(public.d2p_badges(p.id)) b where b = any (p.eyewee_public_badges))))
  from public.eyewee_member_ids r
  left join public.doc2postdoc_profiles p on p.id = coalesce(r.d2p_user_id,
    (select u.id from auth.users u where lower(btrim(u.email)) = r.email and u.email_confirmed_at is not null limit 1))
  where r.member_id = upper(code) and r.is_public
$$;

revoke all on function public.eyewee_forget_former_emails(), public.eyewee_member_id_is_permanent(), public.eyewee_member_row(text),
  public.eyewee_move_member_email(text, text), public.eyewee_member_change_email(text, text), public.d2p_sync_member_id(uuid),
  public.d2p_email_changed(), public.d2p_eyewee_settings(boolean, boolean), public.eyewee_public_page(text)
  from public, anon, authenticated;
grant execute on function public.eyewee_public_page(text), public.eyewee_member_change_email(text, text) to service_role;
grant execute on function public.d2p_eyewee_settings(boolean, boolean) to authenticated;

commit;
